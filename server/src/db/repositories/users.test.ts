import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestPool, resetDatabase } from '../../test/testDb.js';
import { createUser, findUserByEmail, findUserById } from './users.js';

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

const newUser = { email: 'fan@example.com', passwordHash: 'hash', name: 'Fan One' };

describe('users repository', () => {
  it('creates a fan by default and returns the stored user', async () => {
    // arrange & act
    const user = await createUser(pool, newUser);

    // assert
    expect(user).toMatchObject({ email: 'fan@example.com', name: 'Fan One', role: 'fan' });
    expect(user?.id).toEqual(expect.any(String));
    expect(user?.passwordHash).toBe('hash');
  });

  it('creates an admin only when the role is passed explicitly', async () => {
    // arrange & act
    const user = await createUser(pool, { ...newUser, role: 'admin' });

    // assert
    expect(user?.role).toBe('admin');
  });

  it('returns undefined instead of throwing when the email is taken, ignoring case', async () => {
    // arrange
    await createUser(pool, newUser);

    // act
    const duplicate = await createUser(pool, { ...newUser, email: 'FAN@example.com' });

    // assert
    expect(duplicate).toBeUndefined();
  });

  it('finds a user by email ignoring case, and by id', async () => {
    // arrange
    const created = await createUser(pool, newUser);

    // act
    const byEmail = await findUserByEmail(pool, 'Fan@Example.COM');
    const byId = await findUserById(pool, created!.id);

    // assert
    expect(byEmail?.id).toBe(created!.id);
    expect(byId?.email).toBe('fan@example.com');
  });

  it('returns undefined for an unknown email or id', async () => {
    // arrange & act & assert
    expect(await findUserByEmail(pool, 'nobody@example.com')).toBeUndefined();
    expect(await findUserById(pool, '00000000-0000-0000-0000-000000000000')).toBeUndefined();
  });
});
