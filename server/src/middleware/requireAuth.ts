import type { RequestHandler, Response } from 'express';
import { toPublicUser } from '../auth/publicUser.js';
import { verifyToken } from '../auth/tokens.js';
import type { User } from '../contract/index.js';
import { findUserById } from '../db/repositories/index.js';
import type { Db } from '../db/types.js';
import { HttpError } from '../http/HttpError.js';

const STATUS_UNAUTHORIZED = 401;
const BEARER_PATTERN = /^Bearer\s+(\S+)$/i;

export interface RequireAuthDeps {
  db: Db;
  jwtSecret: string;
}

const unauthorized = (): HttpError => new HttpError(STATUS_UNAUTHORIZED, 'Authentication required');

/**
 * Requires a valid Bearer token and loads the user from the database on every request.
 * The role therefore always comes from stored state, never from anything the client sent,
 * so a demotion takes effect on the very next request.
 */
export function requireAuth({ db, jwtSecret }: RequireAuthDeps): RequestHandler {
  return async (req, res, next) => {
    const token = BEARER_PATTERN.exec(req.get('authorization') ?? '')?.[1];
    const userId = token === undefined ? undefined : verifyToken(token, jwtSecret);
    if (userId === undefined) {
      throw unauthorized();
    }
    const user = await findUserById(db, userId);
    if (user === undefined) {
      throw unauthorized();
    }
    res.locals.user = toPublicUser(user);
    next();
  };
}

/** The signed-in user. Only call this in a handler that sits behind `requireAuth`. */
export function getAuthUser(res: Response): User {
  const user: User | undefined = res.locals.user;
  if (user === undefined) {
    throw new Error('getAuthUser called on a route without requireAuth');
  }
  return user;
}
