import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createUser, findUserByEmail } from '../db/repositories/index.js';
import { createTestPool, resetDatabase } from '../test/testDb.js';
import { verifyPassword } from './passwords.js';
import { seedAdmin } from './seedAdmin.js';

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

const credentials = { email: 'admin@example.com', password: 'a-strong-admin-password' };

describe('seedAdmin', () => {
  it('creates an admin whose password verifies', async () => {
    // arrange & act
    const outcome = await seedAdmin(pool, credentials);

    // assert
    const admin = await findUserByEmail(pool, credentials.email);
    expect(outcome).toBe('created');
    expect(admin?.role).toBe('admin');
    expect(await verifyPassword(credentials.password, admin!.passwordHash)).toBe(true);
  });

  it('does nothing when no credentials are configured', async () => {
    // arrange & act
    const outcome = await seedAdmin(pool, undefined);

    // assert
    expect(outcome).toBe('skipped');
    expect((await pool.query('SELECT 1 FROM users')).rowCount).toBe(0);
  });

  it('is safe to run on every start and does not reset an existing password', async () => {
    // arrange
    await seedAdmin(pool, credentials);

    // act
    const outcome = await seedAdmin(pool, { ...credentials, password: 'a-different-password' });

    // assert
    const admin = await findUserByEmail(pool, credentials.email);
    expect(outcome).toBe('exists');
    expect(await verifyPassword(credentials.password, admin!.passwordHash)).toBe(true);
    expect((await pool.query('SELECT 1 FROM users')).rowCount).toBe(1);
  });

  it('never promotes an existing fan who happens to share the email', async () => {
    // arrange
    await createUser(pool, { email: credentials.email, name: 'Fan', passwordHash: 'x' });

    // act
    const outcome = await seedAdmin(pool, credentials);

    // assert
    expect(outcome).toBe('exists');
    expect((await findUserByEmail(pool, credentials.email))?.role).toBe('fan');
  });
});
