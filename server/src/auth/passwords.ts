import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const SCHEME = 'scrypt';
const SALT_BYTES = 16;
const KEY_BYTES = 64;
const SEPARATOR = '$';

const deriveKey = (password: string, salt: Buffer): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_BYTES, (error, key) => (error ? reject(error) : resolve(key)));
  });

/** Returns `scrypt$<salt>$<key>`. Every call uses a fresh random salt. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const key = await deriveKey(password, salt);
  return [SCHEME, salt.toString('hex'), key.toString('hex')].join(SEPARATOR);
}

/** Compares in constant time. A malformed stored value is simply a mismatch, never an error. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, saltHex, keyHex, ...extra] = stored.split(SEPARATOR);
  if (scheme !== SCHEME || saltHex === undefined || keyHex === undefined || extra.length > 0) {
    return false;
  }
  const salt = Buffer.from(saltHex, 'hex');
  const expected = Buffer.from(keyHex, 'hex');
  if (salt.length === 0 || expected.length !== KEY_BYTES) {
    return false;
  }
  const actual = await deriveKey(password, salt);
  return timingSafeEqual(actual, expected);
}
