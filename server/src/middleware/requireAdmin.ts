import type { RequestHandler } from 'express';
import { HttpError } from '../http/HttpError.js';
import { getAuthUser } from './requireAuth.js';

const STATUS_FORBIDDEN = 403;

/** Allows only admins. Must be placed after `requireAuth`, which supplies the stored role. */
export const requireAdmin: RequestHandler = (_req, res, next) => {
  if (getAuthUser(res).role !== 'admin') {
    throw new HttpError(STATUS_FORBIDDEN, 'Admin access required');
  }
  next();
};
