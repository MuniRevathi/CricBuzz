import type { Express } from 'express';
import type { Pool } from 'pg';
import { createApp } from '../app.js';
import type { Config } from '../config.js';
import { createTestPool, resetDatabase } from './testDb.js';

/** A fixed secret for tests only. At least 32 characters, like a real one. */
export const TEST_JWT_SECRET = 'test-only-secret-0123456789abcdef0123456789';

export const TEST_CONFIG: Config = {
  port: 0,
  databaseUrl: 'unused-in-tests',
  jwtSecret: TEST_JWT_SECRET,
  matchOvers: 5,
  ballIntervalMs: 2500,
  llm: { provider: 'gemini' },
};

export interface TestContext {
  app: Express;
  pool: Pool;
  config: Config;
}

/** Builds the real app on top of the test database. Call `resetDatabase` between tests. */
export async function createTestContext(): Promise<TestContext> {
  const pool = await createTestPool();
  await resetDatabase(pool);
  return {
    app: createApp({ db: pool, config: TEST_CONFIG, llm: async () => undefined }),
    pool,
    config: TEST_CONFIG,
  };
}
