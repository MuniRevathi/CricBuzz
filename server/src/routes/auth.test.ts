import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { verifyToken } from '../auth/tokens.js';
import { createTestContext, TEST_JWT_SECRET, type TestContext } from '../test/appHarness.js';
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

const signupBody = { email: 'fan@example.com', password: 'a-good-password', name: 'Fan One' };

const signup = (body: object = signupBody) =>
  request(context.app).post('/api/auth/signup').send(body);
const login = (body: object) => request(context.app).post('/api/auth/login').send(body);

describe('POST /api/auth/signup', () => {
  it('creates a fan and returns a token and the user without secrets', async () => {
    // arrange & act
    const response = await signup();

    // assert
    expect(response.status).toBe(201);
    expect(response.body.user).toEqual({
      id: expect.any(String),
      email: 'fan@example.com',
      name: 'Fan One',
      role: 'fan',
    });
    expect(response.body).not.toHaveProperty('user.passwordHash');
    expect(JSON.stringify(response.body)).not.toContain('a-good-password');
    expect(verifyToken(response.body.token, TEST_JWT_SECRET)).toBe(response.body.user.id);
  });

  it('stores a salted hash, never the password', async () => {
    // arrange & act
    await signup();

    // assert
    const stored = await context.pool.query('SELECT password_hash FROM users');
    expect(stored.rows[0].password_hash).not.toContain('a-good-password');
    expect(stored.rows[0].password_hash.startsWith('scrypt$')).toBe(true);
  });

  it('ignores a role sent by the client and always creates a fan', async () => {
    // arrange & act
    const response = await signup({ ...signupBody, role: 'admin' });

    // assert
    expect(response.status).toBe(201);
    expect(response.body.user.role).toBe('fan');
    const stored = await context.pool.query('SELECT role FROM users');
    expect(stored.rows[0].role).toBe('fan');
  });

  it('answers 409 when the email is already registered, ignoring case', async () => {
    // arrange
    await signup();

    // act
    const response = await signup({ ...signupBody, email: 'FAN@example.com' });

    // assert
    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: 'Email already registered' });
  });

  it.each([
    ['missing name', { email: 'a@example.com', password: 'a-good-password' }],
    ['bad email', { email: 'not-an-email', password: 'a-good-password', name: 'A' }],
    ['short password', { email: 'a@example.com', password: 'short', name: 'A' }],
    ['password too long', { email: 'a@example.com', password: 'x'.repeat(200), name: 'A' }],
    ['blank name', { email: 'a@example.com', password: 'a-good-password', name: '   ' }],
    ['non-string fields', { email: 1, password: 2, name: 3 }],
  ])('answers 400 for %s', async (_label, body) => {
    // arrange & act
    const response = await signup(body);

    // assert
    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/^Invalid /);
  });
});

describe('POST /api/auth/login', () => {
  it('returns a token and the user for the right credentials', async () => {
    // arrange
    const created = await signup();

    // act
    const response = await login({ email: 'fan@example.com', password: 'a-good-password' });

    // assert
    expect(response.status).toBe(200);
    expect(response.body.user.id).toBe(created.body.user.id);
    expect(verifyToken(response.body.token, TEST_JWT_SECRET)).toBe(created.body.user.id);
    expect(JSON.stringify(response.body)).not.toContain('scrypt$');
  });

  it('matches the email ignoring case', async () => {
    // arrange
    await signup();

    // act
    const response = await login({ email: 'Fan@Example.COM', password: 'a-good-password' });

    // assert
    expect(response.status).toBe(200);
  });

  it('answers the same 401 for a wrong password and for an unknown email', async () => {
    // arrange
    await signup();

    // act
    const wrongPassword = await login({ email: 'fan@example.com', password: 'wrong-password' });
    const unknownEmail = await login({ email: 'nobody@example.com', password: 'a-good-password' });

    // assert
    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body).toEqual(unknownEmail.body);
    expect(wrongPassword.body).toEqual({ error: 'Invalid email or password' });
  });

  it.each([
    ['no body fields', {}],
    ['missing password', { email: 'fan@example.com' }],
    ['non-string password', { email: 'fan@example.com', password: 123 }],
  ])('answers 400 for %s', async (_label, body) => {
    // arrange & act
    const response = await login(body);

    // assert
    expect(response.status).toBe(400);
  });
});
