import { existsSync } from 'node:fs';

/**
 * Loads `server/.env` into `process.env` for tests when the file exists.
 * Variables already set in the shell win, so CI can provide its own.
 */
const ENV_FILE = '.env';

if (existsSync(ENV_FILE)) {
  process.loadEnvFile(ENV_FILE);
}
