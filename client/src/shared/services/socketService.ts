import { endpoints } from '../constants';
import type { Ball, BallFrame, SocketFrame } from '../types';
import { apiRequest } from './apiClient';
import { createBallSequencer } from './ballSequencer';

export type ConnectionStatus = 'connecting' | 'live' | 'reconnecting' | 'offline';

export interface SocketHandlers {
  /** Called once per ball, in seq order, never twice for the same seq. */
  onBall: (ball: Ball) => void;
  /** Every other frame: commentary, chat, leaderboard, summary. */
  onFrame: (frame: Exclude<SocketFrame, BallFrame>) => void;
  onStatus: (status: ConnectionStatus) => void;
}

export interface MatchSocket {
  close: () => void;
}

const FIRST_RETRY_MS = 500;
const MAX_RETRY_MS = 10_000;

const socketUrl = (matchId: string, since: number): string => {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}${endpoints.socket(matchId, since)}`;
};

const fetchBallsAfter = async (matchId: string, since: number): Promise<Ball[]> =>
  (await apiRequest<{ balls: BallFrame[] }>(endpoints.balls(matchId, since))).balls;

/**
 * The app's only WebSocket. It reconnects with the last seq it delivered, so the server
 * resends exactly the missed balls in order; the sequencer drops duplicates and fills gaps.
 */
export function connectMatchSocket(
  matchId: string,
  startSeq: number,
  handlers: SocketHandlers,
): MatchSocket {
  const sequencer = createBallSequencer(startSeq, handlers.onBall, (since) =>
    fetchBallsAfter(matchId, since),
  );
  let socket: WebSocket | undefined;
  let retryMs = FIRST_RETRY_MS;
  let retryTimer: number | undefined;
  let closed = false;

  const handleMessage = (event: MessageEvent<string>): void => {
    const frame = JSON.parse(event.data) as SocketFrame;
    if (frame.type === 'ball') {
      sequencer.accept(frame);
    } else {
      handlers.onFrame(frame);
    }
  };

  const scheduleReconnect = (): void => {
    if (closed) {
      return;
    }
    handlers.onStatus(navigator.onLine ? 'reconnecting' : 'offline');
    retryTimer = window.setTimeout(open, retryMs);
    retryMs = Math.min(retryMs * 2, MAX_RETRY_MS);
  };

  function open(): void {
    handlers.onStatus(socket === undefined ? 'connecting' : 'reconnecting');
    socket = new WebSocket(socketUrl(matchId, sequencer.cursor()));
    socket.onopen = () => {
      retryMs = FIRST_RETRY_MS;
      handlers.onStatus('live');
    };
    socket.onmessage = handleMessage;
    socket.onclose = scheduleReconnect;
    socket.onerror = () => socket?.close();
  }

  // Coming back online should not wait for the backoff timer.
  const reconnectNow = (): void => {
    window.clearTimeout(retryTimer);
    retryMs = FIRST_RETRY_MS;
    if (socket === undefined || socket.readyState === WebSocket.CLOSED) {
      open();
    }
  };
  window.addEventListener('online', reconnectNow);
  open();

  return {
    close: () => {
      closed = true;
      window.clearTimeout(retryTimer);
      window.removeEventListener('online', reconnectNow);
      socket?.close();
    },
  };
}
