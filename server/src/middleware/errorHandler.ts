import type { ErrorRequestHandler, RequestHandler } from 'express';
import { HttpError } from '../http/HttpError.js';
import { logger } from '../logger.js';

const STATUS_BAD_REQUEST = 400;
const STATUS_NOT_FOUND = 404;
const STATUS_PAYLOAD_TOO_LARGE = 413;
const STATUS_SERVER_ERROR = 500;

/** The body parser tags its failures with a `type` string. */
const bodyParserErrorType = (error: unknown): string | undefined => {
  if (typeof error === 'object' && error !== null && 'type' in error) {
    const { type } = error;
    return typeof type === 'string' ? type : undefined;
  }
  return undefined;
};

const toHttpError = (error: unknown): HttpError | undefined => {
  if (error instanceof HttpError) {
    return error;
  }
  switch (bodyParserErrorType(error)) {
    case 'entity.parse.failed':
      return new HttpError(STATUS_BAD_REQUEST, 'Invalid JSON body');
    case 'entity.too.large':
      return new HttpError(STATUS_PAYLOAD_TOO_LARGE, 'Request body too large');
    default:
      return undefined;
  }
};

export const notFound: RequestHandler = (_req, res) => {
  res.status(STATUS_NOT_FOUND).json({ error: 'Not found' });
};

/** Turns any thrown error into JSON. Unexpected errors are logged and never leaked. */
export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  const httpError = toHttpError(error);
  if (httpError !== undefined) {
    res.status(httpError.status).json({ error: httpError.message });
    return;
  }
  logger.error('Unhandled error', {
    error: error instanceof Error ? error.message : String(error),
  });
  res.status(STATUS_SERVER_ERROR).json({ error: 'Internal server error' });
};
