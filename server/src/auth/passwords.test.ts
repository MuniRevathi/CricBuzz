import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from './passwords.js';

describe('hashPassword', () => {
  it('does not contain the plaintext password', async () => {
    // arrange & act
    const hash = await hashPassword('correct horse battery');

    // assert
    expect(hash).not.toContain('correct horse battery');
    expect(hash.startsWith('scrypt$')).toBe(true);
  });

  it('salts every hash, so the same password hashes differently each time', async () => {
    // arrange & act
    const first = await hashPassword('same-password');
    const second = await hashPassword('same-password');

    // assert
    expect(first).not.toBe(second);
  });
});

describe('verifyPassword', () => {
  it('accepts the right password', async () => {
    // arrange
    const hash = await hashPassword('right-password');

    // act & assert
    expect(await verifyPassword('right-password', hash)).toBe(true);
  });

  it('rejects a wrong password', async () => {
    // arrange
    const hash = await hashPassword('right-password');

    // act & assert
    expect(await verifyPassword('wrong-password', hash)).toBe(false);
  });

  it.each(['', 'plaintext', 'scrypt$onlytwo', 'bcrypt$aa$bb', 'scrypt$zz$zz', 'scrypt$$'])(
    'returns false, without throwing, for the malformed stored value %j',
    async (stored) => {
      // arrange & act & assert
      expect(await verifyPassword('anything', stored)).toBe(false);
    },
  );
});
