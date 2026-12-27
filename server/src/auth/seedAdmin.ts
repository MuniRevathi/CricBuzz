import type { AdminCredentials } from '../config.js';
import { createUser } from '../db/repositories/index.js';
import type { Db } from '../db/types.js';
import { hashPassword } from './passwords.js';

export type SeedAdminOutcome = 'created' | 'exists' | 'skipped';

/**
 * Creates the admin account from configuration if that email is not registered yet.
 * It never changes an existing account: not its password, and not a fan's role.
 */
export async function seedAdmin(
  db: Db,
  credentials: AdminCredentials | undefined,
): Promise<SeedAdminOutcome> {
  if (credentials === undefined) {
    return 'skipped';
  }
  const admin = await createUser(db, {
    email: credentials.email,
    name: 'Admin',
    passwordHash: await hashPassword(credentials.password),
    role: 'admin',
  });
  return admin === undefined ? 'exists' : 'created';
}
