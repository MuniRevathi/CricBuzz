import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { hashPassword, verifyPassword } from '../auth/passwords.js';
import { toPublicUser } from '../auth/publicUser.js';
import { signToken } from '../auth/tokens.js';
import type { AuthResponse } from '../contract/index.js';
import { createUser, findUserByEmail, type UserRecord } from '../db/repositories/index.js';
import type { Db } from '../db/types.js';
import { HttpError } from '../http/HttpError.js';
import { parseBody } from '../http/parseBody.js';

const STATUS_CREATED = 201;
const STATUS_UNAUTHORIZED = 401;
const STATUS_CONFLICT = 409;

const MAX_EMAIL_LENGTH = 254;
const MIN_PASSWORD_LENGTH = 8;
/** Caps the work scrypt does per request. */
const MAX_PASSWORD_LENGTH = 128;
const MAX_NAME_LENGTH = 100;
const DECOY_PASSWORD_BYTES = 16;

const signupSchema = z.object({
  email: z.string().trim().max(MAX_EMAIL_LENGTH).pipe(z.email()),
  password: z.string().min(MIN_PASSWORD_LENGTH).max(MAX_PASSWORD_LENGTH),
  name: z.string().trim().min(1).max(MAX_NAME_LENGTH),
});

const loginSchema = z.object({
  email: z.string().trim().min(1).max(MAX_EMAIL_LENGTH),
  password: z.string().min(1).max(MAX_PASSWORD_LENGTH),
});

export interface AuthRouterDeps {
  db: Db;
  jwtSecret: string;
}

const toAuthResponse = (user: UserRecord, jwtSecret: string): AuthResponse => ({
  token: signToken(user.id, jwtSecret),
  user: toPublicUser(user),
});

/** POST /api/auth/signup and POST /api/auth/login. */
export function authRouter({ db, jwtSecret }: AuthRouterDeps): Router {
  const router = Router();
  // Checked against when the email is unknown, so both failures take about as long.
  const decoyHash = hashPassword(randomBytes(DECOY_PASSWORD_BYTES).toString('hex'));

  router.post('/signup', async (req, res) => {
    const { email, password, name } = parseBody(signupSchema, req.body);
    const user = await createUser(db, { email, name, passwordHash: await hashPassword(password) });
    if (user === undefined) {
      throw new HttpError(STATUS_CONFLICT, 'Email already registered');
    }
    res.status(STATUS_CREATED).json(toAuthResponse(user, jwtSecret));
  });

  router.post('/login', async (req, res) => {
    const { email, password } = parseBody(loginSchema, req.body);
    const user = await findUserByEmail(db, email);
    const matches = await verifyPassword(password, user?.passwordHash ?? (await decoyHash));
    if (user === undefined || !matches) {
      throw new HttpError(STATUS_UNAUTHORIZED, 'Invalid email or password');
    }
    res.json(toAuthResponse(user, jwtSecret));
  });

  return router;
}
