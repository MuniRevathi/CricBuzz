import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Ball } from '../contract/index.js';
import { listBallsSince } from '../db/repositories/index.js';
import { createTestPool, resetDatabase } from '../test/testDb.js';
import { createMatchSimulator } from './matchSimulator.js';
import { rosterFor } from './rosters.js';

// Rolls that map to a known outcome in OUTCOME_TABLE.
const DOT = 0;
const SINGLE = 0.3;
const SIX = 0.85;
const WICKET = 0.97;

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

/** A random source that replays the given rolls in order, then repeats the last one. */
const scripted = (rolls: number[]) => {
  let index = 0;
  return () => {
    const roll = rolls[Math.min(index, rolls.length - 1)] ?? DOT;
    index += 1;
    return roll;
  };
};

const options = (rolls: number[], maxOvers = 5) => ({
  matchId: 'demo',
  maxOvers,
  random: scripted(rolls),
});

describe('createMatchSimulator', () => {
  it('stores the first ball as seq 1 of innings 1 with the opener batting', async () => {
    // arrange
    const simulator = await createMatchSimulator(pool, options([DOT]));

    // act
    const ball = await simulator.step();

    // assert
    expect(ball).toMatchObject({ seq: 1, innings: 1, over: 1, ball: 1, runs: 0 });
    expect(ball.batter).toBe(rosterFor('HYD')[0]);
    expect(await listBallsSince(pool, 'demo', 0)).toEqual([ball]);
  });

  it('keeps seq gapless and the score consistent when steps overlap', async () => {
    // arrange
    const simulator = await createMatchSimulator(pool, options([SINGLE, SIX, DOT, WICKET]));

    // act
    const returned = await Promise.all(Array.from({ length: 10 }, () => simulator.step()));

    // assert
    const stored = await listBallsSince(pool, 'demo', 0);
    expect(stored.map((ball) => ball.seq)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(returned.map((ball) => ball.seq)).toEqual(stored.map((ball) => ball.seq));
    const last = stored.at(-1) as Ball;
    expect(last.score.runs).toBe(stored.reduce((total, ball) => total + ball.runs, 0));
    expect(last.score.legalBalls).toBe(stored.filter((ball) => ball.legal).length);
  });

  it('starts innings 2 for the other team after the last over, without resetting seq', async () => {
    // arrange: a one-over innings, six dot balls
    const simulator = await createMatchSimulator(pool, options([DOT], 1));
    for (let index = 0; index < 6; index += 1) {
      await simulator.step();
    }

    // act
    const next = await simulator.step();

    // assert
    expect(next).toMatchObject({ seq: 7, innings: 2, over: 1, ball: 1 });
    expect(next.score).toMatchObject({ team: 'MUM', runs: 0, legalBalls: 1 });
    expect(next.batter).toBe(rosterFor('MUM')[0]);
  });

  it('ends an innings when ten wickets fall, even with overs to spare', async () => {
    // arrange
    const simulator = await createMatchSimulator(pool, options([WICKET], 20));
    for (let index = 0; index < 10; index += 1) {
      await simulator.step();
    }

    // act
    const next = await simulator.step();

    // assert
    expect(next).toMatchObject({ innings: 2, seq: 11 });
  });

  it('keeps counting innings upward when the match loops', async () => {
    // arrange: two one-over innings, then a third
    const simulator = await createMatchSimulator(pool, options([DOT], 1));
    for (let index = 0; index < 12; index += 1) {
      await simulator.step();
    }

    // act
    const next = await simulator.step();

    // assert
    expect(next).toMatchObject({ innings: 3, seq: 13 });
    expect(next.score.team).toBe('HYD');
  });
});

describe('resuming after a restart', () => {
  const rolls = [SINGLE, SIX, DOT, WICKET, SINGLE, DOT, SIX, SINGLE, DOT];

  it('carries on exactly as one uninterrupted simulator would', async () => {
    // arrange: the control run plays nine balls without stopping
    const control = await createMatchSimulator(pool, options(rolls));
    for (let index = 0; index < 9; index += 1) {
      await control.step();
    }
    const expected = await listBallsSince(pool, 'demo', 0);
    await resetDatabase(pool);

    // act: eight balls, then a brand-new simulator plays the ninth
    const before = await createMatchSimulator(pool, options(rolls));
    for (let index = 0; index < 8; index += 1) {
      await before.step();
    }
    const after = await createMatchSimulator(pool, options(rolls.slice(8)));
    await after.step();

    // assert
    expect(await listBallsSince(pool, 'demo', 0)).toEqual(expected);
  });

  it('starts the next innings when the previous one had already finished', async () => {
    // arrange
    const before = await createMatchSimulator(pool, options([DOT], 1));
    for (let index = 0; index < 6; index += 1) {
      await before.step();
    }

    // act
    const after = await createMatchSimulator(pool, options([DOT], 1));
    const next = await after.step();

    // assert
    expect(next).toMatchObject({ seq: 7, innings: 2 });
  });
});

describe('subscribe', () => {
  it('tells listeners about a ball only after it is stored', async () => {
    // arrange
    const simulator = await createMatchSimulator(pool, options([SIX]));
    const seenInDatabase: number[] = [];
    simulator.subscribe((ball) => {
      // The listener runs synchronously, so ask the database from a follow-up.
      void listBallsSince(pool, 'demo', ball.seq - 1).then((rows) => {
        seenInDatabase.push(...rows.map((row) => row.seq));
      });
    });

    // act
    const ball = await simulator.step();
    await new Promise((resolve) => setTimeout(resolve, 50));

    // assert
    expect(seenInDatabase).toEqual([ball.seq]);
  });

  it('delivers each ball to every listener, in order', async () => {
    // arrange
    const simulator = await createMatchSimulator(pool, options([DOT]));
    const first: number[] = [];
    const second: number[] = [];
    simulator.subscribe((ball) => first.push(ball.seq));
    simulator.subscribe((ball) => second.push(ball.seq));

    // act
    await simulator.step();
    await simulator.step();

    // assert
    expect(first).toEqual([1, 2]);
    expect(second).toEqual([1, 2]);
  });

  it('stops notifying a listener once it unsubscribes', async () => {
    // arrange
    const simulator = await createMatchSimulator(pool, options([DOT]));
    const seen: number[] = [];
    const unsubscribe = simulator.subscribe((ball) => seen.push(ball.seq));
    await simulator.step();

    // act
    unsubscribe();
    await simulator.step();

    // assert
    expect(seen).toEqual([1]);
  });

  it('keeps the feed running when a listener throws, and still tells the others', async () => {
    // arrange
    const simulator = await createMatchSimulator(pool, options([DOT]));
    const seen: number[] = [];
    simulator.subscribe(() => {
      throw new Error('listener bug');
    });
    simulator.subscribe((ball) => seen.push(ball.seq));

    // act
    const ball = await simulator.step();

    // assert
    expect(ball.seq).toBe(1);
    expect(seen).toEqual([1]);
  });
});

describe('when storing a ball fails', () => {
  it('leaves the innings where it was, so the next step is not skipped', async () => {
    // arrange: a database whose first transaction cannot start
    let failNext = true;
    const flaky = {
      query: pool.query.bind(pool),
      connect: async () => {
        if (failNext) {
          failNext = false;
          throw new Error('connection lost');
        }
        return pool.connect();
      },
    } as unknown as Pool;
    const simulator = await createMatchSimulator(flaky, options([SIX]));

    // act
    await expect(simulator.step()).rejects.toThrow('connection lost');
    const ball = await simulator.step();

    // assert
    expect(ball).toMatchObject({ seq: 1, over: 1, ball: 1, runs: 6 });
    expect(ball.score).toMatchObject({ runs: 6, legalBalls: 1 });
  });
});
