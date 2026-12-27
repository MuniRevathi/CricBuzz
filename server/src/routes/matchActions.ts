import type { Request, RequestHandler } from 'express';
import { Router } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod';
import { answerQuestion } from '../ai/ask.js';
import type { Llm } from '../ai/llm.js';
import { moderate } from '../ai/moderation.js';
import type { Ball, SocketFrame } from '../contract/index.js';
import { insertMessage, listRecentMessages, matchExists } from '../db/repositories/index.js';
import { HttpError } from '../http/HttpError.js';
import { parseBody } from '../http/parseBody.js';
import { requireAdmin } from '../middleware/requireAdmin.js';
import { getAuthUser, requireAuth } from '../middleware/requireAuth.js';
import { tryRecordChatAttempt } from '../services/chatRateLimit.js';
import {
  getLeaderboard,
  listMyPredictions,
  submitPrediction,
} from '../services/predictionService.js';

const STATUS_CREATED = 201;
const STATUS_NOT_FOUND = 404;
const STATUS_CONFLICT = 409;
const STATUS_UNPROCESSABLE = 422;
const STATUS_TOO_MANY = 429;

const MAX_CHAT_LENGTH = 280;
const MAX_QUESTION_LENGTH = 300;
const RECENT_CHAT_LIMIT = 50;
const MAX_SIMULATE_COUNT = 30;

const predictionSchema = z.object({
  innings: z.number().int().positive(),
  over: z.number().int().positive(),
  bucket: z.enum(['0-5', '6-10', '11+']),
});
const chatSchema = z.object({ text: z.string().trim().min(1).max(MAX_CHAT_LENGTH) });
const askSchema = z.object({ question: z.string().trim().min(1).max(MAX_QUESTION_LENGTH) });
const simulateSchema = z.object({
  count: z.number().int().min(1).max(MAX_SIMULATE_COUNT).default(1),
});

export interface MatchActionsDeps {
  db: Pick<Pool, 'connect' | 'query'>;
  jwtSecret: string;
  maxOvers: number;
  llm: Llm;
  /** Pushes a frame to every fan watching the match. */
  publish: (matchId: string, frame: SocketFrame) => void;
  /** Plays one simulated ball. Absent in tests that do not need it. */
  step?: () => Promise<Ball>;
}

const matchIdOf = (req: Request): string => String(req.params.id);

/**
 * Predictions, leaderboard, chat, ask and admin simulate, all under /api/matches/:id.
 * Mounted with `mergeParams` so `:id` is visible here.
 */
export function matchActionsRouter(deps: MatchActionsDeps): Router {
  const { db, maxOvers, llm, publish } = deps;
  const router = Router({ mergeParams: true });
  const auth = requireAuth({ db, jwtSecret: deps.jwtSecret });

  const requireMatch: RequestHandler = async (req, _res, next) => {
    if (!(await matchExists(db, matchIdOf(req)))) {
      throw new HttpError(STATUS_NOT_FOUND, 'Match not found');
    }
    next();
  };
  router.use(requireMatch);

  router.post('/predictions', auth, async (req, res) => {
    const body = parseBody(predictionSchema, req.body);
    const userId = getAuthUser(res).id;
    const result = await submitPrediction(
      db,
      { matchId: matchIdOf(req), userId, ...body },
      maxOvers,
    );
    if (!result.ok) {
      const message =
        result.reason === 'duplicate'
          ? 'You already predicted this over'
          : `Predictions for that over are closed. Open over: innings ${result.window.innings}, over ${result.window.over}`;
      throw new HttpError(STATUS_CONFLICT, message);
    }
    res.status(STATUS_CREATED).json({ prediction: result.prediction });
  });

  router.get('/predictions', auth, async (req, res) => {
    res.json({ predictions: await listMyPredictions(db, matchIdOf(req), getAuthUser(res).id) });
  });

  router.get('/leaderboard', async (req, res) => {
    res.json({ leaderboard: await getLeaderboard(db, matchIdOf(req)) });
  });

  router.get('/chat', async (req, res) => {
    res.json({ messages: await listRecentMessages(db, matchIdOf(req), RECENT_CHAT_LIMIT) });
  });

  router.post('/chat', auth, async (req, res) => {
    const { text } = parseBody(chatSchema, req.body);
    const user = getAuthUser(res);
    // The limit is checked before moderation, so a flood cannot run up LLM calls.
    if (!(await tryRecordChatAttempt(db, user.id))) {
      throw new HttpError(STATUS_TOO_MANY, 'Slow down: at most 5 messages every 10 seconds');
    }
    if ((await moderate(llm, text)) === 'block') {
      throw new HttpError(STATUS_UNPROCESSABLE, 'Message blocked by moderation');
    }
    const message = await insertMessage(db, { matchId: matchIdOf(req), userId: user.id, text });
    publish(message.matchId, { type: 'chat', message });
    res.status(STATUS_CREATED).json({ message });
  });

  router.post('/ask', async (req, res) => {
    const { question } = parseBody(askSchema, req.body);
    res.json({ answer: await answerQuestion(db, llm, matchIdOf(req), question) });
  });

  router.post('/simulate', auth, requireAdmin, async (req, res) => {
    const { count } = parseBody(simulateSchema, req.body ?? {});
    if (deps.step === undefined) {
      throw new HttpError(STATUS_NOT_FOUND, 'Simulator is not running');
    }
    const balls: Ball[] = [];
    for (let index = 0; index < count; index += 1) {
      balls.push(await deps.step());
    }
    res.status(STATUS_CREATED).json({ ball: balls.at(-1), balls });
  });

  return router;
}
