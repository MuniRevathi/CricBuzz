import type { Db } from '../types.js';

/** Stores the highlights for an innings, replacing any earlier summary. */
export async function saveSummary(
  db: Db,
  matchId: string,
  innings: number,
  highlights: string[],
): Promise<void> {
  await db.query(
    `INSERT INTO innings_summaries (match_id, innings, highlights) VALUES ($1, $2, $3)
     ON CONFLICT (match_id, innings) DO UPDATE SET highlights = EXCLUDED.highlights`,
    [matchId, innings, JSON.stringify(highlights)],
  );
}

export async function getSummary(
  db: Db,
  matchId: string,
  innings: number,
): Promise<string[] | undefined> {
  const result = await db.query<{ highlights: string[] }>(
    'SELECT highlights FROM innings_summaries WHERE match_id = $1 AND innings = $2',
    [matchId, innings],
  );
  return result.rows[0]?.highlights;
}
