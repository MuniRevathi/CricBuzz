import type { Pool } from 'pg';
import type {
  Ball,
  Bucket,
  LeaderboardEntry,
  Prediction,
  PredictionWindow,
} from '../contract/index.js';
import { getLatestBall } from '../db/repositories/index.js';
import type { Db } from '../db/types.js';
import { BALLS_PER_OVER, settlePrediction } from '../domain/index.js';

const MAX_WICKETS = 10;

type PoolDb = Pick<Pool, 'connect' | 'query'>;

const inningsEnded = (ball: Ball, maxOvers: number): boolean =>
  ball.score.wickets >= MAX_WICKETS || ball.score.legalBalls >= maxOvers * BALLS_PER_OVER;

/**
 * The one over open for predictions: the over after the one in play. An over locks the
 * moment its first delivery is stored, even if that delivery is a wide.
 */
export function windowAfter(latest: Ball | undefined, maxOvers: number): PredictionWindow {
  if (latest === undefined) {
    return { innings: 1, over: 1 };
  }
  if (inningsEnded(latest, maxOvers) || latest.over >= maxOvers) {
    return { innings: latest.innings + 1, over: 1 };
  }
  return { innings: latest.innings, over: latest.over + 1 };
}

export async function getPredictionWindow(
  db: Db,
  matchId: string,
  maxOvers: number,
): Promise<PredictionWindow> {
  return windowAfter(await getLatestBall(db, matchId), maxOvers);
}

export type SubmitResult =
  | { ok: true; prediction: Prediction }
  | { ok: false; reason: 'locked' | 'duplicate'; window: PredictionWindow };

interface SubmitInput {
  matchId: string;
  userId: string;
  innings: number;
  over: number;
  bucket: Bucket;
}

/**
 * Stores a prediction if its over is still open. Locking the match row, the same lock the
 * simulator takes to store a ball, means a ball cannot start that over mid-check.
 */
export async function submitPrediction(
  db: PoolDb,
  input: SubmitInput,
  maxOvers: number,
): Promise<SubmitResult> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT id FROM matches WHERE id = $1 FOR UPDATE', [input.matchId]);
    const window = windowAfter(await getLatestBall(client, input.matchId), maxOvers);
    if (window.innings !== input.innings || window.over !== input.over) {
      await client.query('ROLLBACK');
      return { ok: false, reason: 'locked', window };
    }
    const inserted = await client.query<{ status: Prediction['status'] }>(
      `INSERT INTO predictions (match_id, user_id, innings, over, bucket)
       VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING RETURNING status`,
      [input.matchId, input.userId, input.innings, input.over, input.bucket],
    );
    await client.query('COMMIT');
    if (inserted.rowCount === 0) {
      return { ok: false, reason: 'duplicate', window };
    }
    return { ok: true, prediction: { ...input, status: 'pending' } };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/** Settles every pending prediction for one over, once. Returns how many changed. */
async function settleOver(db: Db, matchId: string, innings: number, over: number): Promise<number> {
  const totals = await db.query<{ runs: number }>(
    'SELECT COALESCE(SUM(runs), 0)::int AS runs FROM balls WHERE match_id = $1 AND innings = $2 AND over = $3',
    [matchId, innings, over],
  );
  const runs = totals.rows[0]?.runs ?? 0;
  const pending = await db.query<{ user_id: string; bucket: Bucket }>(
    `SELECT user_id, bucket FROM predictions
      WHERE match_id = $1 AND innings = $2 AND over = $3 AND status = 'pending'`,
    [matchId, innings, over],
  );
  let changed = 0;
  for (const row of pending.rows) {
    const outcome = settlePrediction(row.bucket, runs);
    const points = outcome.status === 'settled' ? outcome.points : null;
    // `status = 'pending'` makes a second settlement pass a no-op.
    const result = await db.query(
      `UPDATE predictions SET status = $5, points = $6, settled_at = now()
        WHERE match_id = $1 AND user_id = $2 AND innings = $3 AND over = $4 AND status = 'pending'`,
      [matchId, row.user_id, innings, over, outcome.status, points],
    );
    changed += result.rowCount ?? 0;
  }
  return changed;
}

/** Voids predictions for overs of this innings that will now never be bowled. */
async function voidUnplayed(
  db: Db,
  matchId: string,
  innings: number,
  lastOver: number,
): Promise<number> {
  const result = await db.query(
    `UPDATE predictions SET status = 'void', settled_at = now()
      WHERE match_id = $1 AND innings = $2 AND over > $3 AND status = 'pending'`,
    [matchId, innings, lastOver],
  );
  return result.rowCount ?? 0;
}

/**
 * Called after every stored ball. Settles the over when it completes, and when an innings
 * ends mid-over. Returns true when anything changed, so the caller can push a leaderboard.
 */
export async function settleAfterBall(db: Db, ball: Ball, maxOvers: number): Promise<boolean> {
  const overComplete = ball.legal && ball.score.legalBalls % BALLS_PER_OVER === 0;
  const ended = inningsEnded(ball, maxOvers);
  if (!overComplete && !ended) {
    return false;
  }
  let changed = await settleOver(db, ball.matchId, ball.innings, ball.over);
  if (ended) {
    changed += await voidUnplayed(db, ball.matchId, ball.innings, ball.over);
  }
  return changed > 0;
}

/** Total points per fan, highest first. Fans with equal points share a rank. */
export async function getLeaderboard(db: Db, matchId: string): Promise<LeaderboardEntry[]> {
  const result = await db.query<{ user_id: string; name: string; points: number; rank: number }>(
    `SELECT p.user_id, u.name, COALESCE(SUM(p.points), 0)::int AS points,
            RANK() OVER (ORDER BY COALESCE(SUM(p.points), 0) DESC)::int AS rank
       FROM predictions p JOIN users u ON u.id = p.user_id
      WHERE p.match_id = $1
      GROUP BY p.user_id, u.name
      ORDER BY points DESC, u.name ASC
      LIMIT 50`,
    [matchId],
  );
  return result.rows.map((row) => ({
    userId: row.user_id,
    name: row.name,
    points: row.points,
    rank: row.rank,
  }));
}

/** A fan's own predictions for a match, newest first. */
export async function listMyPredictions(
  db: Db,
  matchId: string,
  userId: string,
): Promise<Prediction[]> {
  const result = await db.query<{
    innings: number;
    over: number;
    bucket: Bucket;
    status: Prediction['status'];
    points: number | null;
  }>(
    `SELECT innings, over, bucket, status, points FROM predictions
      WHERE match_id = $1 AND user_id = $2 ORDER BY innings DESC, over DESC LIMIT 20`,
    [matchId, userId],
  );
  return result.rows.map((row) => {
    const prediction: Prediction = {
      matchId,
      userId,
      innings: row.innings,
      over: row.over,
      bucket: row.bucket,
      status: row.status,
    };
    return row.points == null ? prediction : { ...prediction, points: row.points };
  });
}
