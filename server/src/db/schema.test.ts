import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestPool, resetDatabase } from '../test/testDb.js';
import { migrate } from './migrate.js';
import { seedDemoMatch } from './seed.js';

const UNIQUE_VIOLATION = '23505';
const CHECK_VIOLATION = '23514';

let pool: Pool;

beforeAll(async () => {
  pool = await createTestPool();
});

beforeEach(async () => {
  await resetDatabase(pool);
});

afterAll(async () => {
  await pool.end();
});

const insertUser = async (email: string, role = 'fan'): Promise<string> => {
  const result = await pool.query<{ id: string }>(
    `INSERT INTO users (email, password_hash, name, role) VALUES ($1, 'hash', 'Test', $2) RETURNING id`,
    [email, role],
  );
  return result.rows[0]!.id;
};

const insertPredictionRow = (userId: string, bucket = '0-5') =>
  pool.query(
    `INSERT INTO predictions (match_id, user_id, innings, over, bucket) VALUES ('demo', $1, 1, 2, $2)`,
    [userId, bucket],
  );

describe('migrate and seed', () => {
  it('can run more than once without error', async () => {
    // arrange & act & assert
    await expect(migrate(pool)).resolves.toBeUndefined();
    await expect(migrate(pool)).resolves.toBeUndefined();
  });

  it('seeds the demo match exactly once', async () => {
    // arrange & act
    await seedDemoMatch(pool);
    await seedDemoMatch(pool);

    // assert
    const result = await pool.query(`SELECT id FROM matches WHERE id = 'demo'`);
    expect(result.rows).toHaveLength(1);
  });
});

describe('constraints', () => {
  it('rejects a second prediction for the same fan, innings and over', async () => {
    // arrange
    const userId = await insertUser('fan@example.com');
    await insertPredictionRow(userId);

    // act & assert
    await expect(insertPredictionRow(userId, '6-10')).rejects.toMatchObject({
      code: UNIQUE_VIOLATION,
    });
  });

  it('rejects a bucket outside 0-5, 6-10 and 11+', async () => {
    // arrange
    const userId = await insertUser('fan@example.com');

    // act & assert
    await expect(insertPredictionRow(userId, '99')).rejects.toMatchObject({
      code: CHECK_VIOLATION,
    });
  });

  it('rejects a second ball with the same match and seq', async () => {
    // arrange
    const insertBallRow = () =>
      pool.query(
        `INSERT INTO balls (match_id, seq, innings, over, ball, legal, kind, runs, extras, wicket, batter, score)
         VALUES ('demo', 1, 1, 1, 1, true, 'run', 1, 0, false, 'A', '{}')`,
      );
    await insertBallRow();

    // act & assert
    await expect(insertBallRow()).rejects.toMatchObject({ code: UNIQUE_VIOLATION });
  });

  it('rejects an unknown role', async () => {
    // arrange & act & assert
    await expect(insertUser('x@example.com', 'superuser')).rejects.toMatchObject({
      code: CHECK_VIOLATION,
    });
  });

  it('treats emails as case-insensitive duplicates', async () => {
    // arrange
    await insertUser('Fan@Example.com');

    // act & assert
    await expect(insertUser('fan@example.com')).rejects.toMatchObject({ code: UNIQUE_VIOLATION });
  });
});
