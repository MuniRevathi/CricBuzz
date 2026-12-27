import type { Pool } from 'pg';

/**
 * Anything that can run a query: a pool, or a client inside a transaction.
 * Repositories accept this so callers can group several calls in one transaction.
 */
export type Db = Pick<Pool, 'query'>;
