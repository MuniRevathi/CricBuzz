import type { Db } from '../types.js';

/** Every match id, oldest first. */
export async function listMatchIds(db: Db): Promise<string[]> {
  const result = await db.query<{ id: string }>('SELECT id FROM matches ORDER BY created_at, id');
  return result.rows.map((row) => row.id);
}

export async function matchExists(db: Db, matchId: string): Promise<boolean> {
  const result = await db.query('SELECT 1 FROM matches WHERE id = $1', [matchId]);
  return (result.rowCount ?? 0) > 0;
}
