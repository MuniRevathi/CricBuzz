import { Pool } from 'pg';

/** Opens a connection pool. The caller owns it and must call `pool.end()` on shutdown. */
export function createPool(connectionString: string): Pool {
  return new Pool({ connectionString });
}
