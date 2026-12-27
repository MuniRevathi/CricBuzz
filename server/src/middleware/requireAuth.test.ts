import express, { type Express } from 'express';
import jwt from 'jsonwebtoken';
import type { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { hashPassword } from '../auth/passwords.js';
import { signToken } from '../auth/tokens.js';
import { createUser, type UserRecord } from '../db/repositories/index.js';
import { TEST_JWT_SECRET } from '../test/appHarness.js';
import { createTestPool, resetDatabase } from '../test/testDb.js';
import { errorHandler } from './errorHandler.js';
import { requireAdmin } from './requireAdmin.js';
import { getAuthUser, requireAuth } from './requireAuth.js';

let pool: Pool;
let app: Express;
let fan: UserRecord;

beforeAll(async () => {
  pool = await createTestPool();
  const deps = { db: pool, jwtSecret: TEST_JWT_SECRET };
  app = express();
  app.get('/me', requireAuth(deps), (_req, res) => {
    res.json(getAuthUser(res));
  });
  app.get('/admin', requireAuth(deps), requireAdmin, (_req, res) => {
    res.json({ ok: true });
  });
  app.use(errorHandler);
});

beforeEach(async () => {
  await resetDatabase(pool);
  const created = await createUser(pool, {
    email: 'fan@example.com',
    name: 'Fan',
    passwordHash: await hashPassword('a-good-password'),
  });
  fan = created!;
});

afterAll(async () => {
  await pool.end();
});

const bearer = (token: string) => `Bearer ${token}`;

describe('requireAuth', () => {
  it('answers 401 when there is no Authorization header', async () => {
    // arrange & act
    const response = await request(app).get('/me');

    // assert
    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: 'Authentication required' });
  });

  it.each(['Basic abc123', 'Bearer', 'Bearer not-a-real-token', 'Token abc'])(
    'answers 401 for the header %j',
    async (header) => {
      // arrange & act
      const response = await request(app).get('/me').set('Authorization', header);

      // assert
      expect(response.status).toBe(401);
    },
  );

  it('answers 401 for an expired token', async () => {
    // arrange
    const expired = jwt.sign({}, TEST_JWT_SECRET, {
      subject: fan.id,
      algorithm: 'HS256',
      expiresIn: -10,
    });

    // act
    const response = await request(app).get('/me').set('Authorization', bearer(expired));

    // assert
    expect(response.status).toBe(401);
  });

  it('answers 401 when the token belongs to a user that no longer exists', async () => {
    // arrange
    const token = signToken(fan.id, TEST_JWT_SECRET);
    await pool.query('DELETE FROM users WHERE id = $1', [fan.id]);

    // act
    const response = await request(app).get('/me').set('Authorization', bearer(token));

    // assert
    expect(response.status).toBe(401);
  });

  it('accepts a valid token and exposes the user without the password hash', async () => {
    // arrange
    const token = signToken(fan.id, TEST_JWT_SECRET);

    // act
    const response = await request(app).get('/me').set('Authorization', bearer(token));

    // assert
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      id: fan.id,
      email: 'fan@example.com',
      name: 'Fan',
      role: 'fan',
    });
  });

  it('accepts the scheme in any letter case', async () => {
    // arrange
    const token = signToken(fan.id, TEST_JWT_SECRET);

    // act
    const response = await request(app).get('/me').set('Authorization', `bearer ${token}`);

    // assert
    expect(response.status).toBe(200);
  });
});

describe('requireAdmin', () => {
  it('answers 403 to a signed-in fan', async () => {
    // arrange
    const token = signToken(fan.id, TEST_JWT_SECRET);

    // act
    const response = await request(app).get('/admin').set('Authorization', bearer(token));

    // assert
    expect(response.status).toBe(403);
    expect(response.body).toEqual({ error: 'Admin access required' });
  });

  it('answers 401, not 403, when nobody is signed in', async () => {
    // arrange & act
    const response = await request(app).get('/admin');

    // assert
    expect(response.status).toBe(401);
  });

  it('ignores a role claim forged into a validly signed token', async () => {
    // arrange: the secret is known to the test, so this token is genuinely signed
    const forged = jwt.sign({ role: 'admin' }, TEST_JWT_SECRET, {
      subject: fan.id,
      algorithm: 'HS256',
    });

    // act
    const response = await request(app).get('/admin').set('Authorization', bearer(forged));

    // assert
    expect(response.status).toBe(403);
  });

  it('lets a real admin through', async () => {
    // arrange
    const admin = await createUser(pool, {
      email: 'admin@example.com',
      name: 'Admin',
      passwordHash: 'x',
      role: 'admin',
    });
    const token = signToken(admin!.id, TEST_JWT_SECRET);

    // act
    const response = await request(app).get('/admin').set('Authorization', bearer(token));

    // assert
    expect(response.status).toBe(200);
  });

  it('follows the database role on every request, so demotion takes effect at once', async () => {
    // arrange
    const token = signToken(fan.id, TEST_JWT_SECRET);
    await pool.query(`UPDATE users SET role = 'admin' WHERE id = $1`, [fan.id]);
    const whilePromoted = await request(app).get('/admin').set('Authorization', bearer(token));

    // act
    await pool.query(`UPDATE users SET role = 'fan' WHERE id = $1`, [fan.id]);
    const afterDemotion = await request(app).get('/admin').set('Authorization', bearer(token));

    // assert
    expect(whilePromoted.status).toBe(200);
    expect(afterDemotion.status).toBe(403);
  });
});
