import type { Pool } from 'pg';

/** Fixed by the brief: 5 messages per 10 seconds, per fan. */
export const CHAT_LIMIT = 5;
export const CHAT_WINDOW_MS = 10_000;

/**
 * Records a chat attempt if the fan is under the limit, and reports whether it was allowed.
 * A per-user advisory lock makes the count-then-insert atomic, so several tabs sending at
 * once still share one allowance.
 */
export async function tryRecordChatAttempt(
  db: Pick<Pool, 'connect'>,
  userId: string,
): Promise<boolean> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [userId]);
    const since = new Date(Date.now() - CHAT_WINDOW_MS);
    const counted = await client.query<{ attempts: number }>(
      'SELECT count(*)::int AS attempts FROM chat_attempts WHERE user_id = $1 AND created_at > $2',
      [userId, since],
    );
    const allowed = (counted.rows[0]?.attempts ?? 0) < CHAT_LIMIT;
    if (allowed) {
      await client.query('INSERT INTO chat_attempts (user_id) VALUES ($1)', [userId]);
    }
    await client.query('COMMIT');
    return allowed;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
