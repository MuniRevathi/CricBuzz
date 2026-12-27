type Level = 'info' | 'warn' | 'error';

type Fields = Record<string, unknown>;

/** One JSON object per line, so a hosting platform can search and filter the output. */
function write(level: Level, message: string, fields: Fields = {}): void {
  const line = JSON.stringify({ level, time: new Date().toISOString(), message, ...fields });
  const stream = level === 'error' ? process.stderr : process.stdout;
  stream.write(`${line}\n`);
}

/** The only place that writes to the console. Never pass a secret in `fields`. */
export const logger = {
  info: (message: string, fields?: Fields): void => write('info', message, fields),
  warn: (message: string, fields?: Fields): void => write('warn', message, fields),
  error: (message: string, fields?: Fields): void => write('error', message, fields),
};
