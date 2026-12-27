import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Ball } from '../../contract/index.js';
import { makeBall } from '../../test/factories.js';
import { createTestPool, resetDatabase } from '../../test/testDb.js';
import {
  appendBall,
  getLatestBall,
  getLatestSeq,
  insertBall,
  listBallsSince,
  listInningsBalls,
} from './balls.js';
import { saveCommentary } from './commentary.js';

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

describe('balls repository', () => {
  it('returns 0 as the latest seq for a match with no balls', async () => {
    // arrange & act & assert
    expect(await getLatestSeq(pool, 'demo')).toBe(0);
  });

  it('returns the highest stored seq', async () => {
    // arrange
    await insertBall(pool, makeBall({ seq: 1 }));
    await insertBall(pool, makeBall({ seq: 2, ball: 2 }));

    // act & assert
    expect(await getLatestSeq(pool, 'demo')).toBe(2);
  });

  it('lists only balls after the cursor, in ascending seq order', async () => {
    // arrange: insert out of order on purpose
    await insertBall(pool, makeBall({ seq: 3, ball: 3 }));
    await insertBall(pool, makeBall({ seq: 1, ball: 1 }));
    await insertBall(pool, makeBall({ seq: 2, ball: 2 }));

    // act
    const balls = await listBallsSince(pool, 'demo', 1);

    // assert
    expect(balls.map((ball) => ball.seq)).toEqual([2, 3]);
  });

  it('returns every ball when the cursor is 0', async () => {
    // arrange
    await insertBall(pool, makeBall({ seq: 1 }));
    await insertBall(pool, makeBall({ seq: 2, ball: 2 }));

    // act
    const balls = await listBallsSince(pool, 'demo', 0);

    // assert
    expect(balls).toHaveLength(2);
  });

  it('round-trips every field, including the score snapshot', async () => {
    // arrange
    const ball = makeBall({ seq: 1, kind: 'wide', legal: false, runs: 1, extras: 1 });
    await insertBall(pool, ball);

    // act
    const [stored] = await listBallsSince(pool, 'demo', 0);

    // assert
    expect(stored).toEqual(ball);
  });

  it('leaves commentary undefined until it is saved, then includes it', async () => {
    // arrange
    await insertBall(pool, makeBall({ seq: 1 }));
    const [before] = await listBallsSince(pool, 'demo', 0);

    // act
    await saveCommentary(pool, 'demo', 1, 'Cracking drive for four.');
    const [after] = await listBallsSince(pool, 'demo', 0);

    // assert
    expect(before?.commentary).toBeUndefined();
    expect(after?.commentary).toBe('Cracking drive for four.');
  });

  it('overwrites commentary when it is saved twice', async () => {
    // arrange
    await insertBall(pool, makeBall({ seq: 1 }));
    await saveCommentary(pool, 'demo', 1, 'First line.');

    // act
    await saveCommentary(pool, 'demo', 1, 'Second line.');
    const [stored] = await listBallsSince(pool, 'demo', 0);

    // assert
    expect(stored?.commentary).toBe('Second line.');
  });

  it('keeps match seqs independent', async () => {
    // arrange
    await pool.query(`INSERT INTO matches (id) VALUES ('other')`);
    await insertBall(pool, makeBall({ seq: 1 }));
    await insertBall(pool, makeBall({ matchId: 'other', seq: 1 }));

    // act & assert
    expect(await listBallsSince(pool, 'other', 0)).toHaveLength(1);
    expect(await getLatestSeq(pool, 'other')).toBe(1);
  });
});

const withoutSeq = (overrides = {}): Omit<Ball, 'seq'> => {
  const ball: Partial<Ball> = makeBall(overrides);
  delete ball.seq;
  return ball as Omit<Ball, 'seq'>;
};

describe('appendBall', () => {
  it('numbers balls 1, 2, 3 and returns each with its seq', async () => {
    // arrange & act
    const first = await appendBall(pool, withoutSeq());
    const second = await appendBall(pool, withoutSeq());
    const third = await appendBall(pool, withoutSeq());

    // assert
    expect([first.seq, second.seq, third.seq]).toEqual([1, 2, 3]);
    expect(await listBallsSince(pool, 'demo', 0)).toHaveLength(3);
  });

  it('numbers each match independently', async () => {
    // arrange
    await pool.query(`INSERT INTO matches (id) VALUES ('other')`);

    // act
    await appendBall(pool, withoutSeq());
    await appendBall(pool, withoutSeq());
    const otherFirst = await appendBall(pool, withoutSeq({ matchId: 'other' }));

    // assert
    expect(otherFirst.seq).toBe(1);
  });

  it('gives 25 simultaneous appends the seqs 1 to 25 with no gap and no repeat', async () => {
    // arrange & act
    const results = await Promise.all(
      Array.from({ length: 25 }, () => appendBall(pool, withoutSeq())),
    );

    // assert
    const stored = await listBallsSince(pool, 'demo', 0);
    const expected = Array.from({ length: 25 }, (_unused, index) => index + 1);
    expect(results.map((ball) => ball.seq).sort((a, b) => a - b)).toEqual(expected);
    expect(stored.map((ball) => ball.seq)).toEqual(expected);
  });

  it('does not use up a seq when the insert fails', async () => {
    // arrange
    await appendBall(pool, withoutSeq());

    // act: negative runs violates a check constraint
    await expect(appendBall(pool, withoutSeq({ runs: -1 }))).rejects.toThrow();
    const next = await appendBall(pool, withoutSeq());

    // assert
    expect(next.seq).toBe(2);
  });

  it('makes a ball readable as soon as the returned promise resolves', async () => {
    // arrange & act
    const ball = await appendBall(pool, withoutSeq({ runs: 6 }));

    // assert
    const [stored] = await listBallsSince(pool, 'demo', ball.seq - 1);
    expect(stored).toEqual(ball);
  });
});

describe('getLatestBall and listInningsBalls', () => {
  it('returns undefined when the match has no balls', async () => {
    // arrange & act & assert
    expect(await getLatestBall(pool, 'demo')).toBeUndefined();
  });

  it('returns the ball with the highest seq', async () => {
    // arrange
    await appendBall(pool, withoutSeq({ runs: 1 }));
    await appendBall(pool, withoutSeq({ runs: 6 }));

    // act
    const latest = await getLatestBall(pool, 'demo');

    // assert
    expect(latest).toMatchObject({ seq: 2, runs: 6 });
  });

  it('lists only the requested innings, in order', async () => {
    // arrange
    await appendBall(pool, withoutSeq({ innings: 1 }));
    await appendBall(pool, withoutSeq({ innings: 2 }));
    await appendBall(pool, withoutSeq({ innings: 2 }));

    // act
    const balls = await listInningsBalls(pool, 'demo', 2);

    // assert
    expect(balls.map((ball) => ball.seq)).toEqual([2, 3]);
  });
});

describe('listBallsSince with a limit', () => {
  it('returns at most the limit, starting right after the cursor', async () => {
    // arrange
    for (let index = 0; index < 5; index += 1) {
      await appendBall(pool, withoutSeq());
    }

    // act
    const page = await listBallsSince(pool, 'demo', 1, 2);

    // assert
    expect(page.map((ball) => ball.seq)).toEqual([2, 3]);
  });
});
