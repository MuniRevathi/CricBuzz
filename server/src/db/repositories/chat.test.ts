import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestPool, resetDatabase } from '../../test/testDb.js';
import { countAttemptsSince, insertMessage, listRecentMessages, recordAttempt } from './chat.js';
import { getSummary, saveSummary } from './summaries.js';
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

describe('chat repository', () => {
  it('stores a message and returns it with the sender name and an ISO timestamp', async () => {
    // arrange & act
    const message = await insertMessage(pool, { matchId: 'demo', userId, text: 'What a shot!' });

    // assert
    expect(message).toMatchObject({ matchId: 'demo', userId, name: 'Fan', text: 'What a shot!' });
    expect(new Date(message.createdAt).toISOString()).toBe(message.createdAt);
  });

  it('lists the most recent messages oldest first, capped at the limit', async () => {
    // arrange
    for (const text of ['one', 'two', 'three']) {
      await insertMessage(pool, { matchId: 'demo', userId, text });
    }

    // act
    const messages = await listRecentMessages(pool, 'demo', 2);

    // assert
    expect(messages.map((message) => message.text)).toEqual(['two', 'three']);
  });

  it('returns an empty array, not undefined, when there are no messages', async () => {
    // arrange & act & assert
    expect(await listRecentMessages(pool, 'demo', 50)).toEqual([]);
  });

  it('counts only attempts after the given time', async () => {
    // arrange
    await recordAttempt(pool, userId);
    await recordAttempt(pool, userId);
    const longAgo = new Date(Date.now() - 60_000);
    const inFuture = new Date(Date.now() + 60_000);

    // act & assert
    expect(await countAttemptsSince(pool, userId, longAgo)).toBe(2);
    expect(await countAttemptsSince(pool, userId, inFuture)).toBe(0);
  });

  it('counts attempts per user', async () => {
    // arrange
    const other = await createUser(pool, { email: 'b@example.com', passwordHash: 'h', name: 'B' });
    await recordAttempt(pool, userId);
    await recordAttempt(pool, other!.id);

    // act & assert
    expect(await countAttemptsSince(pool, userId, new Date(0))).toBe(1);
  });
});

describe('summaries repository', () => {
  it('stores highlights and reads them back in order', async () => {
    // arrange
    await saveSummary(pool, 'demo', 1, ['first', 'second', 'third']);

    // act & assert
    expect(await getSummary(pool, 'demo', 1)).toEqual(['first', 'second', 'third']);
  });

  it('replaces an earlier summary for the same innings', async () => {
    // arrange
    await saveSummary(pool, 'demo', 1, ['old']);

    // act
    await saveSummary(pool, 'demo', 1, ['new']);

    // assert
    expect(await getSummary(pool, 'demo', 1)).toEqual(['new']);
  });

  it('returns undefined when no summary exists', async () => {
    // arrange & act & assert
    expect(await getSummary(pool, 'demo', 2)).toBeUndefined();
  });
});
