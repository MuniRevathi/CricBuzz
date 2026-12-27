import type { z } from 'zod';
import { HttpError } from './HttpError.js';

const STATUS_BAD_REQUEST = 400;

/**
 * Validates a request body against a schema. On failure it throws a 400 that names the
 * invalid fields but never echoes what the client sent.
 */
export function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (result.success) {
    return result.data;
  }
  const fields = new Set(result.error.issues.map((issue) => String(issue.path[0] ?? 'body')));
  throw new HttpError(STATUS_BAD_REQUEST, `Invalid ${[...fields].join(', ')}`);
}
