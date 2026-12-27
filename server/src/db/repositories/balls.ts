import type { Ball, BallKind, CommentarySource, Score } from '../../contract/index.js';
import type { Pool } from 'pg';
import type { Db } from '../types.js';

interface BallRow {
  match_id: string;
  seq: number;
  innings: number;
  over: number;
  ball: number;
  legal: boolean;
  kind: BallKind;
  runs: number;
  extras: number;
  wicket: boolean;
  batter: string;
  score: Score;
  commentary: string | null;
  commentary_source: CommentarySource | null;
}

const toBall = (row: BallRow): Ball => {
  const ball: Ball = {
    matchId: row.match_id,
    seq: row.seq,
    innings: row.innings,
    over: row.over,
    ball: row.ball,
    legal: row.legal,
    kind: row.kind,
    runs: row.runs,
    extras: row.extras,
    wicket: row.wicket,
    batter: row.batter,
    score: row.score,
  };
  // Absence is `undefined`, never `null`.
  return row.commentary == null
    ? ball
    : {
        ...ball,
        commentary: row.commentary,
        commentarySource: row.commentary_source ?? 'template',
      };
};

/**
 * Stores one delivery. A repeated `(matchId, seq)` throws, because that means the
 * caller allocated a sequence number twice.
 */
export async function insertBall(db: Db, ball: Ball): Promise<void> {
  await db.query(
    `INSERT INTO balls
       (match_id, seq, innings, over, ball, legal, kind, runs, extras, wicket, batter, score)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [
      ball.matchId,
      ball.seq,
      ball.innings,
      ball.over,
      ball.ball,
      ball.legal,
      ball.kind,
      ball.runs,
      ball.extras,
      ball.wicket,
      ball.batter,
      JSON.stringify(ball.score),
    ],
  );
}

const SELECT_BALLS = `
  SELECT b.match_id, b.seq, b.innings, b.over, b.ball, b.legal, b.kind, b.runs,
         b.extras, b.wicket, b.batter, b.score, c.text AS commentary, c.source AS commentary_source
    FROM balls b
    LEFT JOIN commentary c ON c.match_id = b.match_id AND c.seq = b.seq`;

/**
 * Balls with `seq > since`, ascending, including commentary once it has been saved.
 * Pass `limit` to page through a long history; omit it for everything after the cursor.
 */
export async function listBallsSince(
  db: Db,
  matchId: string,
  since: number,
  limit?: number,
): Promise<Ball[]> {
  const result = await db.query<BallRow>(
    `${SELECT_BALLS}
      WHERE b.match_id = $1 AND b.seq > $2
      ORDER BY b.seq ASC
      LIMIT $3::int`,
    [matchId, since, limit ?? null],
  );
  return result.rows.map(toBall);
}

/** Every ball of one innings, ascending. */
export async function listInningsBalls(db: Db, matchId: string, innings: number): Promise<Ball[]> {
  const result = await db.query<BallRow>(
    `${SELECT_BALLS}
      WHERE b.match_id = $1 AND b.innings = $2
      ORDER BY b.seq ASC`,
    [matchId, innings],
  );
  return result.rows.map(toBall);
}

/** The most recently stored ball, or `undefined` when the match has none. */
export async function getLatestBall(db: Db, matchId: string): Promise<Ball | undefined> {
  const result = await db.query<BallRow>(
    `${SELECT_BALLS}
      WHERE b.match_id = $1
      ORDER BY b.seq DESC
      LIMIT 1`,
    [matchId],
  );
  const row = result.rows[0];
  return row === undefined ? undefined : toBall(row);
}

/** Highest stored `seq` for the match, or 0 when it has no balls yet. */
export async function getLatestSeq(db: Db, matchId: string): Promise<number> {
  const result = await db.query<{ seq: number }>(
    'SELECT COALESCE(MAX(seq), 0)::int AS seq FROM balls WHERE match_id = $1',
    [matchId],
  );
  return result.rows[0]?.seq ?? 0;
}

/**
 * Stores a delivery and gives it the next `seq` for its match, which is how a gapless
 * sequence is guaranteed. Locking the match row serialises concurrent writers, so two
 * appends can never read the same highest `seq`. If the insert fails, the transaction
 * rolls back and the number is not used up.
 */
export async function appendBall(
  db: Pick<Pool, 'connect'>,
  ball: Omit<Ball, 'seq'>,
): Promise<Ball> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT id FROM matches WHERE id = $1 FOR UPDATE', [ball.matchId]);
    const seq = (await getLatestSeq(client, ball.matchId)) + 1;
    const stored: Ball = { ...ball, seq };
    await insertBall(client, stored);
    await client.query('COMMIT');
    return stored;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
