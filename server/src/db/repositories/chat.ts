import type { ChatMessage } from '../../contract/index.js';
import type { Db } from '../types.js';

export interface NewChatMessage {
  matchId: string;
  userId: string;
  text: string;
}

interface ChatRow {
  id: string;
  match_id: string;
  user_id: string;
  name: string;
  text: string;
  created_at: Date;
}

const toChatMessage = (row: ChatRow): ChatMessage => ({
  id: row.id,
  matchId: row.match_id,
  userId: row.user_id,
  name: row.name,
  text: row.text,
  createdAt: row.created_at.toISOString(),
});

/** Stores a message and returns it with the sender's display name. */
export async function insertMessage(db: Db, message: NewChatMessage): Promise<ChatMessage> {
  const result = await db.query<ChatRow>(
    `WITH inserted AS (
       INSERT INTO chat_messages (match_id, user_id, text)
       VALUES ($1, $2, $3)
       RETURNING id, match_id, user_id, text, created_at
     )
     SELECT i.id, i.match_id, i.user_id, u.name, i.text, i.created_at
       FROM inserted i JOIN users u ON u.id = i.user_id`,
    [message.matchId, message.userId, message.text],
  );
  return toChatMessage(result.rows[0]!);
}

/** The latest `limit` messages for a match, oldest first. */
export async function listRecentMessages(
  db: Db,
  matchId: string,
  limit: number,
): Promise<ChatMessage[]> {
  const result = await db.query<ChatRow>(
    `SELECT * FROM (
       SELECT m.id, m.match_id, m.user_id, u.name, m.text, m.created_at
         FROM chat_messages m JOIN users u ON u.id = m.user_id
        WHERE m.match_id = $1
        ORDER BY m.id DESC
        LIMIT $2
     ) recent
     ORDER BY id ASC`,
    [matchId, limit],
  );
  return result.rows.map(toChatMessage);
}

/** Records that a fan tried to send a message. Backs the per-user rate limit. */
export async function recordAttempt(db: Db, userId: string): Promise<void> {
  await db.query('INSERT INTO chat_attempts (user_id) VALUES ($1)', [userId]);
}

export async function countAttemptsSince(db: Db, userId: string, since: Date): Promise<number> {
  const result = await db.query<{ attempts: number }>(
    'SELECT count(*)::int AS attempts FROM chat_attempts WHERE user_id = $1 AND created_at > $2',
    [userId, since],
  );
  return result.rows[0]?.attempts ?? 0;
}
