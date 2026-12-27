import { logger } from '../logger.js';

export type LlmProvider = 'gemini' | 'groq';

export interface LlmSettings {
  provider: LlmProvider;
  apiKey?: string;
  model?: string;
  /** Our own cap, kept below the provider's free-tier limit so we never trigger 429s. */
  maxPerMinute?: number;
}

export interface LlmRequest {
  system: string;
  prompt: string;
  maxTokens: number;
  /**
   * "low" (commentary) only runs while spare budget remains, so moderation and
   * "Ask the match" (default "high") are never starved by the feed.
   */
  priority?: 'low' | 'high';
  /** Ask the provider for a JSON object reply instead of free text. */
  json?: boolean;
}

/** Returns the model's text, or `undefined` when it is unavailable. Never throws. */
export type Llm = (request: LlmRequest) => Promise<string | undefined>;

const DEFAULT_MODELS: Record<LlmProvider, string> = {
  // gemini-2.5-flash-lite is no longer offered to new keys (Google returns 404 for it).
  gemini: 'gemini-3.5-flash-lite',
  groq: 'llama-3.1-8b-instant',
};

const TIMEOUT_MS = 4000;
const DEFAULT_MAX_PER_MINUTE = 10;
const MINUTE_MS = 60_000;
/** Calls per minute kept back for high-priority requests. */
const HIGH_PRIORITY_RESERVE = 3;
const MAX_CONCURRENT = 4;
/** After a quota or auth error, stop calling for a while instead of hammering the provider. */
const COOLDOWN_MS = 60_000;
const STATUS_UNAUTHORIZED = 401;
const STATUS_FORBIDDEN = 403;
const STATUS_RATE_LIMITED = 429;
/** "High demand" from the provider: usually gone within a second or two, so retry once. */
const STATUS_UNAVAILABLE = 503;
const RETRY_DELAY_MS = 1500;

type Caller = (
  request: LlmRequest,
  apiKey: string,
  model: string,
  signal: AbortSignal,
) => Promise<Response>;

/**
 * New AI Studio keys (prefix "AQ.") are rejected with 404 on generateContent when sent in
 * the x-goog-api-key header, but accepted as the `key` query parameter, so that is used.
 * The URL is never logged, so the key cannot leak into logs.
 */
const callGemini: Caller = (request, apiKey, model, signal) =>
  fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: request.system }] },
        contents: [{ role: 'user', parts: [{ text: request.prompt }] }],
        generationConfig: {
          temperature: 0.4,
          maxOutputTokens: request.maxTokens,
          ...(request.json === true ? { responseMimeType: 'application/json' } : {}),
        },
      }),
    },
  );

const callGroq: Caller = (request, apiKey, model, signal) =>
  fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      temperature: 0.4,
      max_tokens: request.maxTokens,
      ...(request.json === true ? { response_format: { type: 'json_object' } } : {}),
      messages: [
        { role: 'system', content: request.system },
        { role: 'user', content: request.prompt },
      ],
    }),
  });

interface GeminiBody {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[];
}
interface GroqBody {
  choices?: { message?: { content?: string } }[];
}

/** The provider's own error message, shortened. Never includes the request or the key. */
const readProviderError = async (response: Response): Promise<string | undefined> => {
  try {
    const body = (await response.json()) as { error?: { message?: string } };
    return body.error?.message?.slice(0, 200);
  } catch {
    return undefined;
  }
};

const extractText = (provider: LlmProvider, body: unknown): string | undefined => {
  const text =
    provider === 'gemini'
      ? (body as GeminiBody).candidates?.[0]?.content?.parts
          ?.filter((part) => part.thought !== true)
          .map((part) => part.text ?? '')
          .join('')
      : (body as GroqBody).choices?.[0]?.message?.content;
  const trimmed = text?.trim();
  return trimmed === undefined || trimmed === '' ? undefined : trimmed;
};

/**
 * Builds the LLM client. With no API key it always returns `undefined`, so every caller
 * must have a deterministic fallback. The key never leaves the server.
 */
export function createLlm({
  provider,
  apiKey,
  model,
  maxPerMinute = DEFAULT_MAX_PER_MINUTE,
}: LlmSettings): Llm {
  if (apiKey === undefined || apiKey === '') {
    return async () => undefined;
  }
  const resolvedModel = model ?? DEFAULT_MODELS[provider];
  const caller = provider === 'gemini' ? callGemini : callGroq;
  let active = 0;
  let pausedUntil = 0;
  const recent: number[] = [];

  /** Rolling one-minute budget. Low priority stops early to leave room for high priority. */
  const takeBudget = (priority: 'low' | 'high'): boolean => {
    const now = Date.now();
    while (recent.length > 0 && (recent[0] ?? 0) <= now - MINUTE_MS) {
      recent.shift();
    }
    const limit =
      priority === 'low' ? Math.max(maxPerMinute - HIGH_PRIORITY_RESERVE, 1) : maxPerMinute;
    if (recent.length >= limit) {
      return false;
    }
    recent.push(now);
    return true;
  };

  return async (request) => {
    if (
      active >= MAX_CONCURRENT ||
      Date.now() < pausedUntil ||
      !takeBudget(request.priority ?? 'high')
    ) {
      return undefined;
    }
    active += 1;
    try {
      const send = () => caller(request, apiKey, resolvedModel, AbortSignal.timeout(TIMEOUT_MS));
      let response = await send();
      if (response.status === STATUS_UNAVAILABLE) {
        await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
        response = await send();
      }
      if (!response.ok) {
        if (
          [STATUS_UNAUTHORIZED, STATUS_FORBIDDEN, STATUS_RATE_LIMITED].includes(response.status)
        ) {
          pausedUntil = Date.now() + COOLDOWN_MS;
        }
        logger.warn('LLM request failed', {
          provider,
          model: resolvedModel,
          status: response.status,
          reason: await readProviderError(response),
        });
        return undefined;
      }
      return extractText(provider, await response.json());
    } catch (error) {
      logger.warn('LLM request error', {
        provider,
        error: error instanceof Error ? error.name : 'unknown',
      });
      return undefined;
    } finally {
      active -= 1;
    }
  };
}
