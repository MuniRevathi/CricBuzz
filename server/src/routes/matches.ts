import { Router } from 'express';
import { z } from 'zod';
import type { BallFrame, Match } from '../contract/index.js';
import {
  getLatestBall,
  listBallsSince,
  listMatchIds,
  matchExists,
} from '../db/repositories/index.js';
import type { Db } from '../db/types.js';
import { HttpError } from '../http/HttpError.js';
import { windowAfter } from '../services/predictionService.js';

const STATUS_BAD_REQUEST = 400;
const STATUS_NOT_FOUND = 404;

/** Digits only, so values like "1e3", "1.5" or "-1" are refused rather than coerced. */
const sinceSchema = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)
  .pipe(z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER))
  .optional();

const parseSince = (raw: unknown): number => {
  const result = sinceSchema.safeParse(raw);
  if (!result.success) {
    throw new HttpError(STATUS_BAD_REQUEST, 'Invalid since');
  }
  return result.data ?? 0;
};

/** Builds the public view of a match from its latest ball. */
async function describeMatch(db: Db, matchId: string, maxOvers: number): Promise<Match> {
  const latest = await getLatestBall(db, matchId);
  const predictionWindow = windowAfter(latest, maxOvers);
  return latest === undefined
    ? { id: matchId, seq: 0, predictionWindow, maxOvers }
    : { id: matchId, seq: latest.seq, score: latest.score, predictionWindow, maxOvers };
}

export interface MatchesRouterDeps {
  db: Db;
  maxOvers: number;
  /** Whether an LLM key is configured. Shown in the UI. */
  aiEnabled: boolean;
}

/** GET /api/matches, /api/matches/:id and /api/matches/:id/balls?since=<seq>. */
export function matchesRouter({ db, maxOvers, aiEnabled }: MatchesRouterDeps): Router {
  const router = Router();

  const requireMatch = async (matchId: string): Promise<void> => {
    if (!(await matchExists(db, matchId))) {
      throw new HttpError(STATUS_NOT_FOUND, 'Match not found');
    }
  };

  router.get('/', async (_req, res) => {
    const ids = await listMatchIds(db);
    res.json({
      matches: await Promise.all(ids.map((id) => describeMatch(db, id, maxOvers))),
      aiEnabled,
    });
  });

  router.get('/:id', async (req, res) => {
    await requireMatch(req.params.id);
    res.json({ match: await describeMatch(db, req.params.id, maxOvers), aiEnabled });
  });

  router.get('/:id/balls', async (req, res) => {
    const since = parseSince(req.query.since);
    await requireMatch(req.params.id);
    const balls = await listBallsSince(db, req.params.id, since);
    const frames: BallFrame[] = balls.map((ball) => ({ type: 'ball', ...ball }));
    res.json({ balls: frames });
  });

  return router;
}
