import type { Db } from './types.js';

/** The always-live match the simulator drives. Fixed by the brief. */
export const DEMO_MATCH_ID = 'demo';

/** Inserts the demo match if it is missing. Safe to run on every start. */
export async function seedDemoMatch(db: Db): Promise<void> {
  await db.query('INSERT INTO matches (id) VALUES ($1) ON CONFLICT DO NOTHING', [DEMO_MATCH_ID]);
}
