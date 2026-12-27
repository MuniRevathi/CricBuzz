import { afterEach, describe, expect, it } from 'vitest';
import { getTestDatabaseUrl } from './testDb.js';

const original = process.env.TEST_DATABASE_URL;

afterEach(() => {
  if (original === undefined) {
    delete process.env.TEST_DATABASE_URL;
  } else {
    process.env.TEST_DATABASE_URL = original;
  }
});

describe('getTestDatabaseUrl', () => {
  it('refuses a database whose name does not end in _test', () => {
    // arrange
    process.env.TEST_DATABASE_URL = 'postgres://u:p@localhost:5432/krikbuzz';

    // act & assert
    expect(() => getTestDatabaseUrl()).toThrow(/must end in "_test"/);
  });

  it('throws a clear message when the variable is missing', () => {
    // arrange
    delete process.env.TEST_DATABASE_URL;

    // act & assert
    expect(() => getTestDatabaseUrl()).toThrow(/TEST_DATABASE_URL is not set/);
  });

  it('accepts a database whose name ends in _test', () => {
    // arrange
    process.env.TEST_DATABASE_URL = 'postgres://u:p@localhost:5432/krikbuzz_test';

    // act & assert
    expect(getTestDatabaseUrl()).toBe('postgres://u:p@localhost:5432/krikbuzz_test');
  });
});
