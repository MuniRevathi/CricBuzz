import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Ball } from '../contract/index.js';
import { appendBall } from '../db/repositories/index.js';
import { makeBall } from '../test/factories.js';
import { createTestContext, type TestContext } from '../test/appHarness.js';
import { resetDatabase } from '../test/testDb.js';

let context: TestContext;

beforeAll(async () => {
  context = await createTestContext();
});

beforeEach(async () => {
  await resetDatabase(context.pool);
});

afterAll(async () => {
  await context.pool.end();
});

const addBalls = async (count: number) => {
  for (let index = 0; index < count; index += 1) {
    const ball: Partial<Ball> = makeBall({ ball: index + 1 });
    delete ball.seq;
    await appendBall(context.pool, ball as Omit<Ball, 'seq'>);
  }
};

describe('GET /api/matches', () => {
  it('lists the demo match with its latest seq and score', async () => {
    // arrange
    await addBalls(2);

    // act
    const response = await request(context.app).get('/api/matches');

    // assert
    expect(response.status).toBe(200);
    expect(response.body.matches).toHaveLength(1);
    expect(response.body.matches[0]).toMatchObject({ id: 'demo', seq: 2 });
    expect(response.body.matches[0].score).toMatchObject({ team: 'HYD' });
  });

  it('shows seq 0 and no score before the first ball', async () => {
    // arrange & act
    const response = await request(context.app).get('/api/matches');

    // assert
    expect(response.body.matches[0]).toEqual({
      id: 'demo',
      seq: 0,
      predictionWindow: { innings: 1, over: 1 },
      maxOvers: 5,
    });
  });
});

describe('GET /api/matches/:id', () => {
  it('returns one match', async () => {
    // arrange
    await addBalls(1);

    // act
    const response = await request(context.app).get('/api/matches/demo');

    // assert
    expect(response.status).toBe(200);
    expect(response.body.match).toMatchObject({ id: 'demo', seq: 1 });
  });

  it('answers 404 for an unknown match', async () => {
    // arrange & act
    const response = await request(context.app).get('/api/matches/nope');

    // assert
    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'Match not found' });
  });
});

describe('GET /api/matches/:id/balls', () => {
  it('returns every ball after the cursor, in ascending seq order', async () => {
    // arrange
    await addBalls(5);

    // act
    const response = await request(context.app).get('/api/matches/demo/balls?since=2');

    // assert
    expect(response.status).toBe(200);
    expect(response.body.balls.map((ball: { seq: number }) => ball.seq)).toEqual([3, 4, 5]);
  });

  it('treats a missing cursor as 0 and returns everything', async () => {
    // arrange
    await addBalls(3);

    // act
    const response = await request(context.app).get('/api/matches/demo/balls');

    // assert
    expect(response.body.balls).toHaveLength(3);
  });

  it('returns an empty list, not an error, when the cursor is already up to date', async () => {
    // arrange
    await addBalls(2);

    // act
    const response = await request(context.app).get('/api/matches/demo/balls?since=2');

    // assert
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ balls: [] });
  });

  it('marks each ball with type "ball", as the contract requires', async () => {
    // arrange
    await addBalls(1);

    // act
    const response = await request(context.app).get('/api/matches/demo/balls?since=0');

    // assert
    expect(response.body.balls[0]).toMatchObject({ type: 'ball', seq: 1, matchId: 'demo' });
  });

  it.each(['-1', 'abc', '1.5', '1e3'])('answers 400 for since=%s', async (since) => {
    // arrange & act
    const response = await request(context.app).get(`/api/matches/demo/balls?since=${since}`);

    // assert
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'Invalid since' });
  });

  it('answers 404 for an unknown match', async () => {
    // arrange & act
    const response = await request(context.app).get('/api/matches/nope/balls?since=0');

    // assert
    expect(response.status).toBe(404);
  });
});
