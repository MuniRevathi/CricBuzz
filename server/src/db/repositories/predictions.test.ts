import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestPool, resetDatabase } from '../../test/testDb.js';
import { findPrediction, insertPrediction } from './predictions.js';
import { createUser } from './users.js';

let pool: Pool;
let userId: string;

beforeAll(async () => {
  pool = await createTestPool();
});

beforeEach(async () => {
  await resetDatabase(pool);
  const user = await createUser(pool, { email: 'fan@example.com', passwordHash: 'h', name: 'Fan' });
  userId = user!.id;
});

afterAll(async () => {
  await pool.end();
});

const input = (overrides = {}) => ({
  matchId: 'demo',
  userId,
  innings: 1,
  over: 2,
  bucket: '6-10' as const,
  ...overrides,
});

describe('predictions repository', () => {
  it('stores a pending prediction with no points yet', async () => {
    // arrange & act
    const prediction = await insertPrediction(pool, input());

    // assert
    expect(prediction).toEqual({ ...input(), status: 'pending' });
    expect(prediction?.points).toBeUndefined();
  });

  it('returns undefined for a second prediction on the same over and keeps the first', async () => {
    // arrange
    await insertPrediction(pool, input({ bucket: '0-5' }));

    // act
    const duplicate = await insertPrediction(pool, input({ bucket: '11+' }));
    const stored = await findPrediction(pool, 'demo', userId, 1, 2);

    // assert
    expect(duplicate).toBeUndefined();
    expect(stored?.bucket).toBe('0-5');
  });

  it('stores exactly one prediction when the same fan submits concurrently', async () => {
    // arrange & act
    const results = await Promise.all(
      Array.from({ length: 8 }, () => insertPrediction(pool, input())),
    );

    // assert
    expect(results.filter((result) => result !== undefined)).toHaveLength(1);
    const count = await pool.query(`SELECT count(*)::int AS n FROM predictions`);
    expect(count.rows[0].n).toBe(1);
  });

  it('allows predictions for different overs and different fans', async () => {
    // arrange
    const other = await createUser(pool, { email: 'b@example.com', passwordHash: 'h', name: 'B' });

    // act
    const nextOver = await insertPrediction(pool, input({ over: 3 }));
    const otherFan = await insertPrediction(pool, input({ userId: other!.id }));

    // assert
    expect(nextOver).toBeDefined();
    expect(otherFan).toBeDefined();
  });

  it('returns undefined when no prediction exists', async () => {
    // arrange & act & assert
    expect(await findPrediction(pool, 'demo', userId, 1, 9)).toBeUndefined();
  });
});
