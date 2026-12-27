import type { CommentarySource } from '../../contract/index.js';
import type { Db } from '../types.js';

/** Saves the commentary line for a stored ball, replacing any earlier line, and who wrote it. */
export async function saveCommentary(
  db: Db,
  matchId: string,
  seq: number,
  text: string,
  source: CommentarySource = 'template',
): Promise<void> {
  await db.query(
    `INSERT INTO commentary (match_id, seq, text, source) VALUES ($1, $2, $3, $4)
     ON CONFLICT (match_id, seq) DO UPDATE SET text = EXCLUDED.text, source = EXCLUDED.source`,
    [matchId, seq, text, source],
  );
}
