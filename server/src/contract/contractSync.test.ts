import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The server keeps its own copy of the client's contract types. This test fails when the
 * two copies drift, so a change on one side cannot silently break the other.
 */
const CLIENT_TYPES_DIR = join(import.meta.dirname, '../../../client/src/shared/types');
const SERVER_TYPES_DIR = import.meta.dirname;
const SYNCED_FILES = ['contractTypes.ts', 'socketTypes.ts', 'index.ts'];

/** NodeNext needs `.js` on relative imports; the client does not. Ignore that difference. */
const normalise = (source: string): string => source.replace(/(from '\.\/[A-Za-z]+)\.js'/g, "$1'");

describe('contract types stay in sync with the client', () => {
  it.each(SYNCED_FILES)('%s is identical on both sides', (file) => {
    // arrange
    const client = readFileSync(join(CLIENT_TYPES_DIR, file), 'utf8');
    const server = readFileSync(join(SERVER_TYPES_DIR, file), 'utf8');

    // act & assert
    expect(normalise(server)).toBe(normalise(client));
  });
});
