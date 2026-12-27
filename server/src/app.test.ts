import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestContext, type TestContext } from './test/appHarness.js';

let context: TestContext;

beforeAll(async () => {
  context = await createTestContext();
});

afterAll(async () => {
  await context.pool.end();
});

describe('GET /api/health', () => {
  it('returns status ok', async () => {
    // arrange & act
    const response = await request(context.app).get('/api/health');

    // assert
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });
});

describe('app wiring', () => {
  it('answers an unknown route with a JSON 404', async () => {
    // arrange & act
    const response = await request(context.app).get('/api/nope');

    // assert
    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'Not found' });
  });

  it('answers malformed JSON with a JSON 400, not a stack trace', async () => {
    // arrange & act
    const response = await request(context.app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": ');

    // assert
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'Invalid JSON body' });
  });

  it('rejects a body over the size limit with 413', async () => {
    // arrange
    const huge = { email: 'a@example.com', password: 'x'.repeat(20_000) };

    // act
    const response = await request(context.app).post('/api/auth/login').send(huge);

    // assert
    expect(response.status).toBe(413);
  });

  it('sets security headers and hides the framework', async () => {
    // arrange & act
    const response = await request(context.app).get('/api/health');

    // assert
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-powered-by']).toBeUndefined();
  });
});
