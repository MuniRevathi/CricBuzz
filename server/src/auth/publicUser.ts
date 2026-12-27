import type { User } from '../contract/index.js';
import type { UserRecord } from '../db/repositories/index.js';

/** Strips the password hash. Always use this before sending a user to a client. */
export function toPublicUser(record: UserRecord): User {
  return { id: record.id, email: record.email, name: record.name, role: record.role };
}
