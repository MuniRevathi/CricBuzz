import type { Db } from './types.js';
import { SCHEMA_SQL } from './schema.js';

/** Creates any missing tables and indexes. Safe to run on every start. */
export async function migrate(db: Db): Promise<void> {
  await db.query(SCHEMA_SQL);
}
