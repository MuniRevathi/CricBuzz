import type { Role, User } from '../../contract/index.js';
import type { Db } from '../types.js';

/** A stored user including the password hash. Never send this to a client. */
export interface UserRecord extends User {
  passwordHash: string;
}

export interface NewUser {
  email: string;
  passwordHash: string;
  name: string;
  /** Defaults to `fan`. Pass `admin` only for the seeded admin account. */
  role?: Role;
}

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  role: Role;
}

const COLUMNS = 'id, email, password_hash, name, role';

const toUserRecord = (row: UserRow): UserRecord => ({
  id: row.id,
  email: row.email,
  name: row.name,
  role: row.role,
  passwordHash: row.password_hash,
});

/** Returns the new user, or `undefined` when the email is already taken (any letter case). */
export async function createUser(db: Db, user: NewUser): Promise<UserRecord | undefined> {
  const result = await db.query<UserRow>(
    `INSERT INTO users (email, password_hash, name, role)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT DO NOTHING
     RETURNING ${COLUMNS}`,
    [user.email, user.passwordHash, user.name, user.role ?? 'fan'],
  );
  const row = result.rows[0];
  return row == null ? undefined : toUserRecord(row);
}

export async function findUserByEmail(db: Db, email: string): Promise<UserRecord | undefined> {
  const result = await db.query<UserRow>(
    `SELECT ${COLUMNS} FROM users WHERE lower(email) = lower($1)`,
    [email],
  );
  const row = result.rows[0];
  return row == null ? undefined : toUserRecord(row);
}

export async function findUserById(db: Db, id: string): Promise<UserRecord | undefined> {
  const result = await db.query<UserRow>(`SELECT ${COLUMNS} FROM users WHERE id = $1`, [id]);
  const row = result.rows[0];
  return row == null ? undefined : toUserRecord(row);
}
