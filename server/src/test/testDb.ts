import type { Pool } from 'pg';
import { createPool } from '../db/pool.js';
import { migrate } from '../db/migrate.js';
import { seedDemoMatch } from '../db/seed.js';

const TEST_DB_SUFFIX = '_test';

const TABLES = [
  'innings_summaries',
  'chat_attempts',
  'chat_messages',
  'predictions',
  'commentary',
  'balls',
  'matches',
  'users',
];

/**
 * Returns the test database URL, or throws.
 * Refusing any name that does not end in `_test` stops a test run from ever
 * truncating the development database by mistake.
 */
export function getTestDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL;
  if (url == null || url === '') {
    throw new Error('TEST_DATABASE_URL is not set. Copy server/.env.example to server/.env.');
  }
  const databaseName = new URL(url).pathname.replace(/^\//, '');
  if (!databaseName.endsWith(TEST_DB_SUFFIX)) {
    throw new Error(`Refusing to run tests against "${databaseName}": name must end in "_test".`);
  }
  return url;
}

/** Opens a pool on the test database and makes sure the schema exists. */
export async function createTestPool(): Promise<Pool> {
  const pool = createPool(getTestDatabaseUrl());
  await migrate(pool);
  return pool;
}

/** Empties every table and restores the seeded demo match. */
export async function resetDatabase(pool: Pool): Promise<void> {
  await pool.query(`TRUNCATE ${TABLES.join(', ')} RESTART IDENTITY CASCADE`);
  await seedDemoMatch(pool);
}
