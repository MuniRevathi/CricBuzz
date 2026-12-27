import { z } from 'zod';
import type { LlmSettings } from './ai/llm.js';

const DEFAULT_PORT = 4000;
const DEFAULT_MATCH_OVERS = 5;
const MAX_MATCH_OVERS = 20;
/** The brief needs at least one ball every 3 seconds, so a longer interval is refused. */
const DEFAULT_BALL_INTERVAL_MS = 2500;
const MIN_BALL_INTERVAL_MS = 100;
const MAX_BALL_INTERVAL_MS = 3000;
const MAX_PORT = 65535;
const MIN_JWT_SECRET_LENGTH = 32;
const MIN_ADMIN_PASSWORD_LENGTH = 8;
const MAX_LLM_PER_MINUTE = 1000;

export interface AdminCredentials {
  email: string;
  password: string;
}

export interface Config {
  port: number;
  databaseUrl: string;
  jwtSecret: string;
  /** Overs in each innings of the demo match. */
  matchOvers: number;
  /** Delay between simulated balls. Never more than 3000. */
  ballIntervalMs: number;
  llm: LlmSettings;
  /** Present only when both admin variables are set. */
  admin?: AdminCredentials;
}

/** Hosting dashboards often leave unused variables blank; treat blank as not set. */
const blankToUndefined = (value: unknown): unknown =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

const envSchema = z.object({
  PORT: z.preprocess(
    blankToUndefined,
    z.coerce.number().int().min(1).max(MAX_PORT).default(DEFAULT_PORT),
  ),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(MIN_JWT_SECRET_LENGTH),
  MATCH_OVERS: z.preprocess(
    blankToUndefined,
    z.coerce.number().int().min(1).max(MAX_MATCH_OVERS).default(DEFAULT_MATCH_OVERS),
  ),
  BALL_INTERVAL_MS: z.preprocess(
    blankToUndefined,
    z.coerce
      .number()
      .int()
      .min(MIN_BALL_INTERVAL_MS)
      .max(MAX_BALL_INTERVAL_MS)
      .default(DEFAULT_BALL_INTERVAL_MS),
  ),
  LLM_PROVIDER: z.preprocess(blankToUndefined, z.enum(['gemini', 'groq']).default('gemini')),
  LLM_API_KEY: z.preprocess(blankToUndefined, z.string().optional()),
  LLM_MODEL: z.preprocess(blankToUndefined, z.string().optional()),
  LLM_MAX_PER_MINUTE: z.preprocess(
    blankToUndefined,
    z.coerce.number().int().min(1).max(MAX_LLM_PER_MINUTE).optional(),
  ),
  ADMIN_EMAIL: z.preprocess(blankToUndefined, z.email().optional()),
  ADMIN_PASSWORD: z.preprocess(
    blankToUndefined,
    z.string().min(MIN_ADMIN_PASSWORD_LENGTH).optional(),
  ),
});

/** Lists each failing variable by name. Never includes a value, so secrets cannot leak. */
const describeIssues = (error: z.ZodError): string =>
  error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ');

/**
 * Reads and validates settings from environment variables, failing fast with a clear
 * message at startup instead of misbehaving later.
 */
export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Invalid environment configuration. ${describeIssues(parsed.error)}`);
  }

  const { PORT, DATABASE_URL, JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD } = parsed.data;
  const {
    MATCH_OVERS,
    BALL_INTERVAL_MS,
    LLM_PROVIDER,
    LLM_API_KEY,
    LLM_MODEL,
    LLM_MAX_PER_MINUTE,
  } = parsed.data;
  const llm: LlmSettings = { provider: LLM_PROVIDER };
  if (LLM_API_KEY !== undefined) {
    llm.apiKey = LLM_API_KEY;
  }
  if (LLM_MODEL !== undefined) {
    llm.model = LLM_MODEL;
  }
  if (LLM_MAX_PER_MINUTE !== undefined) {
    llm.maxPerMinute = LLM_MAX_PER_MINUTE;
  }
  const config: Config = {
    port: PORT,
    databaseUrl: DATABASE_URL,
    jwtSecret: JWT_SECRET,
    matchOvers: MATCH_OVERS,
    ballIntervalMs: BALL_INTERVAL_MS,
    llm,
  };

  if ((ADMIN_EMAIL === undefined) !== (ADMIN_PASSWORD === undefined)) {
    throw new Error(
      'Invalid environment configuration. ADMIN_EMAIL and ADMIN_PASSWORD must be set together.',
    );
  }
  if (ADMIN_EMAIL !== undefined && ADMIN_PASSWORD !== undefined) {
    config.admin = { email: ADMIN_EMAIL, password: ADMIN_PASSWORD };
  }
  return config;
}
