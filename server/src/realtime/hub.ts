import type { IncomingMessage, Server } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import type { Ball, SocketFrame } from '../contract/index.js';
import { listBallsSince, matchExists } from '../db/repositories/index.js';
import type { Db } from '../db/types.js';
import { logger } from '../logger.js';

const SOCKET_PATH = '/ws';
/** Drop a client whose unsent data passes this, instead of buffering without limit. */
const MAX_BUFFERED_BYTES = 1_000_000;
/** Replay is read in pages so one long reconnect cannot load the whole history at once. */
const REPLAY_PAGE_SIZE = 500;
const HEARTBEAT_MS = 30_000;
const CLOSE_POLICY = 1008;
const CLOSE_TOO_SLOW = 1013;
const CLOSE_SERVER_ERROR = 1011;

interface Client {
  socket: WebSocket;
  matchId: string;
  /** Highest ball seq this client has been sent. */
  cursor: number;
  /** While replaying, live frames wait here so none is lost or sent out of order. */
  pending: SocketFrame[] | undefined;
  alive: boolean;
}

export interface Hub {
  /** Sends a stored ball to every client watching its match. */
  publishBall: (ball: Ball) => void;
  /** Sends any other frame (commentary, chat, leaderboard) to a match's clients. */
  publish: (matchId: string, frame: SocketFrame) => void;
  clientCount: () => number;
  close: () => Promise<void>;
}

const parseQuery = (req: IncomingMessage): { matchId?: string; since?: number } => {
  const url = new URL(req.url ?? '', 'http://localhost');
  const matchId = url.searchParams.get('matchId') ?? undefined;
  const rawSince = url.searchParams.get('since') ?? '0';
  const since = /^\d+$/.test(rawSince) ? Number(rawSince) : undefined;
  return { matchId, since };
};

function send(client: Client, frame: SocketFrame): void {
  if (client.socket.readyState !== WebSocket.OPEN) {
    return;
  }
  if (client.socket.bufferedAmount > MAX_BUFFERED_BYTES) {
    client.socket.close(CLOSE_TOO_SLOW, 'Client too slow');
    return;
  }
  client.socket.send(JSON.stringify(frame));
}

/** Sends a frame, skipping any ball the client already has. */
function deliver(client: Client, frame: SocketFrame): void {
  if (frame.type === 'ball') {
    if (frame.seq <= client.cursor) {
      return;
    }
    client.cursor = frame.seq;
  }
  send(client, frame);
}

/** Live frames wait in `pending` while the client is still replaying. */
function route(client: Client, frame: SocketFrame): void {
  if (client.pending !== undefined) {
    client.pending.push(frame);
  } else {
    deliver(client, frame);
  }
}

/** Sends every stored ball after the client's cursor, then the held live frames, then goes live. */
async function replay(db: Db, client: Client): Promise<void> {
  for (;;) {
    const page = await listBallsSince(db, client.matchId, client.cursor, REPLAY_PAGE_SIZE);
    for (const ball of page) {
      deliver(client, { type: 'ball', ...ball });
    }
    if (page.length < REPLAY_PAGE_SIZE) {
      break;
    }
  }
  // Synchronous from here: no other frame can slip in between the flush and going live.
  const held = client.pending ?? [];
  client.pending = undefined;
  for (const frame of held) {
    deliver(client, frame);
  }
}

/** Pings every client; one that missed the previous ping is treated as dead. */
function startHeartbeat(clients: Set<Client>): NodeJS.Timeout {
  return setInterval(() => {
    for (const client of clients) {
      if (!client.alive) {
        client.socket.terminate();
        clients.delete(client);
        continue;
      }
      client.alive = false;
      client.socket.ping();
    }
  }, HEARTBEAT_MS);
}

async function acceptConnection(
  db: Db,
  clients: Set<Client>,
  socket: WebSocket,
  req: IncomingMessage,
): Promise<void> {
  const { matchId, since } = parseQuery(req);
  if (matchId === undefined || since === undefined || !(await matchExists(db, matchId))) {
    socket.close(CLOSE_POLICY, 'Invalid matchId or since');
    return;
  }
  const client: Client = { socket, matchId, cursor: since, pending: [], alive: true };
  clients.add(client);
  socket.on('pong', () => {
    client.alive = true;
  });
  socket.on('close', () => clients.delete(client));
  socket.on('error', () => clients.delete(client));
  try {
    await replay(db, client);
  } catch (error) {
    logger.error('Replay failed', {
      error: error instanceof Error ? error.message : String(error),
    });
    socket.close(CLOSE_SERVER_ERROR, 'Replay failed');
  }
}

/**
 * WebSocket fan-out at /ws?matchId=<id>&since=<seq>.
 *
 * A connecting client first receives every stored ball after `since`, in order, then live
 * ones. Live balls that arrive during replay are held and flushed afterwards, skipping any
 * the replay already covered, so a reconnecting fan never misses or repeats a ball.
 */
export function createHub(server: Server, db: Db): Hub {
  const wss = new WebSocketServer({ server, path: SOCKET_PATH });
  const clients = new Set<Client>();
  wss.on('connection', (socket, req) => {
    void acceptConnection(db, clients, socket, req);
  });
  const heartbeat = startHeartbeat(clients);

  const publish = (matchId: string, frame: SocketFrame): void => {
    for (const client of clients) {
      if (client.matchId === matchId) {
        route(client, frame);
      }
    }
  };

  return {
    publishBall: (ball) => publish(ball.matchId, { type: 'ball', ...ball }),
    publish,
    clientCount: () => clients.size,
    close: () =>
      new Promise((resolve) => {
        clearInterval(heartbeat);
        for (const client of clients) {
          client.socket.terminate();
        }
        wss.close(() => resolve());
      }),
  };
}
