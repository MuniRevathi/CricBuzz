import { existsSync } from 'node:fs';
import { join } from 'node:path';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Pool } from 'pg';
import type { Llm } from './ai/llm.js';
import type { Config } from './config.js';
import type { Ball, SocketFrame } from './contract/index.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { authRouter } from './routes/auth.js';
import { healthRouter } from './routes/health.js';
import { matchActionsRouter } from './routes/matchActions.js';
import { matchesRouter } from './routes/matches.js';

/** Largest JSON request body accepted. Chat and predictions are tiny. */
const JSON_BODY_LIMIT = '10kb';

export interface AppDeps {
  db: Pick<Pool, 'connect' | 'query'>;
  config: Config;
  llm: Llm;
  /** Pushes a frame to a match's fans. A no-op when there is no socket hub (tests). */
  publish?: (matchId: string, frame: SocketFrame) => void;
  /** Plays one simulated ball, for the admin simulate endpoint. */
  step?: () => Promise<Ball>;
  /** Folder with the built React app. When it exists, the server serves it too. */
  clientDir?: string;
}

/** Serves the built client, and index.html for any page route so deep links work. */
function serveClient(app: Express, clientDir: string): void {
  app.use(express.static(clientDir, { index: false, maxAge: '1h' }));
  app.get(/^\/(?!api\/|ws$).*/, (_req, res) => {
    res.sendFile(join(clientDir, 'index.html'));
  });
}

/** Builds the Express app. Takes its dependencies as arguments so tests can supply their own. */
export function createApp({
  db,
  config,
  llm,
  publish = () => undefined,
  step,
  clientDir,
}: AppDeps): Express {
  const app = express();

  app.use(helmet());
  app.use(express.json({ limit: JSON_BODY_LIMIT }));

  app.use('/api/health', healthRouter());
  app.use('/api/auth', authRouter({ db, jwtSecret: config.jwtSecret }));
  app.use(
    '/api/matches/:id',
    matchActionsRouter({
      db,
      jwtSecret: config.jwtSecret,
      maxOvers: config.matchOvers,
      llm,
      publish,
      ...(step === undefined ? {} : { step }),
    }),
  );
  app.use(
    '/api/matches',
    matchesRouter({ db, maxOvers: config.matchOvers, aiEnabled: config.llm.apiKey !== undefined }),
  );

  // Unknown API paths answer with JSON, never with the web page.
  app.use('/api', notFound);
  if (clientDir !== undefined && existsSync(join(clientDir, 'index.html'))) {
    serveClient(app, clientDir);
  }

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
