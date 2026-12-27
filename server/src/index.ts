import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { createApp } from './app.js';
import { createLlm } from './ai/llm.js';
import { seedAdmin } from './auth/seedAdmin.js';
import { loadConfig } from './config.js';
import { createPool } from './db/pool.js';
import { migrate } from './db/migrate.js';
import { DEMO_MATCH_ID, seedDemoMatch } from './db/seed.js';
import { logger } from './logger.js';
import { createHub } from './realtime/hub.js';
import { attachBallPipeline } from './services/ballPipeline.js';
import { createMatchSimulator } from './simulator/matchSimulator.js';
import { startScheduler } from './simulator/scheduler.js';

const LOCAL_ENV_FILE = '.env';
/** Listen on every interface; a hosting platform routes traffic in from outside. */
const HOST = '0.0.0.0';
/** The client build, found relative to this file so it works from any working directory. */
const CLIENT_DIR = resolve(import.meta.dirname, '../../client/dist');

async function main(): Promise<void> {
  // Local development reads `.env`. In production the platform provides the variables.
  if (existsSync(LOCAL_ENV_FILE)) {
    process.loadEnvFile(LOCAL_ENV_FILE);
  }

  const config = loadConfig();
  const pool = createPool(config.databaseUrl);

  await migrate(pool);
  await seedDemoMatch(pool);
  const adminOutcome = await seedAdmin(pool, config.admin);
  logger.info('Database ready', { admin: adminOutcome, ai: config.llm.apiKey !== undefined });

  const llm = createLlm(config.llm);
  const simulator = await createMatchSimulator(pool, {
    matchId: DEMO_MATCH_ID,
    maxOvers: config.matchOvers,
  });

  // The hub needs the HTTP server and the app needs the hub, so attach the app afterwards.
  const server = createServer();
  const hub = createHub(server, pool);
  const app = createApp({
    db: pool,
    config,
    llm,
    publish: hub.publish,
    step: simulator.step,
    clientDir: CLIENT_DIR,
  });
  server.on('request', app);

  attachBallPipeline({ simulator, hub, db: pool, llm, maxOvers: config.matchOvers });

  server.listen(config.port, HOST, () => {
    logger.info('Server listening', { port: config.port });
  });

  // Run exactly one of these per deployment: two would interleave two matches' worth of balls.
  const scheduler = startScheduler(simulator.step, config.ballIntervalMs);
  logger.info('Simulator started', { matchId: DEMO_MATCH_ID, intervalMs: config.ballIntervalMs });

  const shutdown = (signal: string): void => {
    logger.info('Shutting down', { signal });
    void scheduler.stop().then(async () => {
      await hub.close();
      server.close(() => {
        void pool.end().then(() => process.exit(0));
      });
    });
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((error: unknown) => {
  logger.error('Failed to start', {
    error: error instanceof Error ? error.message : String(error),
  });
  process.exit(1);
});
