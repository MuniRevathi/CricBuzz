import type { Bucket, Prediction, PredictionStatus } from '../../contract/index.js';
import type { Db } from '../types.js';

export interface NewPrediction {
  matchId: string;
  userId: string;
  innings: number;
  over: number;
  bucket: Bucket;
}

interface PredictionRow {
  match_id: string;
  user_id: string;
  innings: number;
  over: number;
  bucket: Bucket;
  status: PredictionStatus;
  points: number | null;
}

const COLUMNS = 'match_id, user_id, innings, over, bucket, status, points';

const toPrediction = (row: PredictionRow): Prediction => {
  const prediction: Prediction = {
    matchId: row.match_id,
    userId: row.user_id,
    innings: row.innings,
    over: row.over,
    bucket: row.bucket,
    status: row.status,
  };
  return row.points == null ? prediction : { ...prediction, points: row.points };
};

/**
 * Stores a pending prediction. Returns `undefined` when the fan already predicted this
 * over. The primary key decides, so concurrent requests cannot both succeed.
 */
export async function insertPrediction(
  db: Db,
  prediction: NewPrediction,
): Promise<Prediction | undefined> {
  const result = await db.query<PredictionRow>(
    `INSERT INTO predictions (match_id, user_id, innings, over, bucket)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT DO NOTHING
     RETURNING ${COLUMNS}`,
    [prediction.matchId, prediction.userId, prediction.innings, prediction.over, prediction.bucket],
  );
  const row = result.rows[0];
  return row == null ? undefined : toPrediction(row);
}

export async function findPrediction(
  db: Db,
  matchId: string,
  userId: string,
  innings: number,
  over: number,
): Promise<Prediction | undefined> {
  const result = await db.query<PredictionRow>(
    `SELECT ${COLUMNS} FROM predictions
      WHERE match_id = $1 AND user_id = $2 AND innings = $3 AND over = $4`,
    [matchId, userId, innings, over],
  );
  const row = result.rows[0];
  return row == null ? undefined : toPrediction(row);
}
