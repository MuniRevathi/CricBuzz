import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import { Avatar, Panel, StatusMessage } from '../../../../shared/components';
import { ApiError, errorMessage } from '../../../../shared/services';
import type { ChatMessage } from '../../../../shared/types';
import { sendChat } from '../../data-sources/api';
import { messageReceived, selectChat } from '../../state/slice';
import styles from './ChatPanel.module.css';

const MAX_LENGTH = 280;
const STATUS_BLOCKED = 422;
const STATUS_TOO_FAST = 429;

interface ChatPanelProps {
  matchId: string;
  token?: string;
  currentUserId?: string;
}

/** Distinguishes moderation (422) from the rate limit (429), since they need different advice. */
const describeSendError = (error: unknown): string => {
  if (error instanceof ApiError && error.status === STATUS_BLOCKED) {
    return 'That message was blocked by moderation. Keep it friendly.';
  }
  if (error instanceof ApiError && error.status === STATUS_TOO_FAST) {
    return 'You are sending too fast: at most 5 messages every 10 seconds.';
  }
  return errorMessage(error);
};

const timeOf = (iso: string): string =>
  new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

function MessageList({
  messages,
  currentUserId,
}: {
  messages: ChatMessage[];
  currentUserId?: string;
}) {
  const listRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages.length]);

  return (
    <ol ref={listRef} className={styles.list} aria-label="Chat messages">
      {messages.map((message) => {
        const mine = message.userId === currentUserId;
        return (
          <li key={message.id} className={`${styles.message} ${mine ? styles.mine : ''}`}>
            {!mine && <Avatar name={message.name} seed={message.userId} size="sm" />}
            <div className={styles.bubble}>
              <span className={styles.meta}>
                <strong>{mine ? 'You' : message.name}</strong>
                <time dateTime={message.createdAt}>{timeOf(message.createdAt)}</time>
              </span>
              <span className={styles.text}>{message.text}</span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function Composer({ matchId, token }: { matchId: string; token: string }) {
  const dispatch = useDispatch();
  const [text, setText] = useState('');
  const [error, setError] = useState<string>();
  const [sending, setSending] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (text.trim() === '') {
      return;
    }
    setSending(true);
    setError(undefined);
    try {
      dispatch(messageReceived(await sendChat(matchId, token, text.trim())));
      setText('');
    } catch (caught) {
      setError(describeSendError(caught));
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <form className={styles.form} onSubmit={submit}>
        <label htmlFor="chat-input" className="visually-hidden">
          Message
        </label>
        <input
          id="chat-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={MAX_LENGTH}
          placeholder="Say something to other fans…"
          autoComplete="off"
        />
        <button type="submit" className="btn btn-primary" disabled={sending || text.trim() === ''}>
          Send
        </button>
      </form>
      {error !== undefined && <StatusMessage kind="error" message={error} />}
    </>
  );
}

/** Realtime fan chat for the match. */
export function ChatPanel({ matchId, token, currentUserId }: ChatPanelProps) {
  const { status, messages } = useSelector(selectChat);

  return (
    <Panel title="Fan chat">
      {status === 'loading' && <StatusMessage kind="loading" message="Loading chat…" />}
      {status === 'error' && <StatusMessage kind="error" message="Could not load chat." />}
      {status === 'ready' && messages.length === 0 && (
        <StatusMessage kind="empty" message="No messages yet. Say hello!" />
      )}
      {messages.length > 0 && <MessageList messages={messages} currentUserId={currentUserId} />}
      {token === undefined ? (
        <p className={styles.signin}>
          <Link to="/auth">Sign in</Link> to join the chat.
        </p>
      ) : (
        <Composer matchId={matchId} token={token} />
      )}
    </Panel>
  );
}
