import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { signToken, verifyToken } from './tokens.js';

const SECRET = 'a-test-secret-that-is-at-least-32-characters-long';
const USER_ID = '11111111-1111-1111-1111-111111111111';

const base64url = (value: object): string =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

describe('tokens', () => {
  it('returns the user id from a token it signed', () => {
    // arrange
    const token = signToken(USER_ID, SECRET);

    // act & assert
    expect(verifyToken(token, SECRET)).toBe(USER_ID);
  });

  it('rejects a token signed with a different secret', () => {
    // arrange
    const token = signToken(USER_ID, SECRET);

    // act & assert
    expect(verifyToken(token, 'another-secret-that-is-also-32-chars-long!!')).toBeUndefined();
  });

  it('rejects an expired token', () => {
    // arrange
    const expired = jwt.sign({}, SECRET, { subject: USER_ID, algorithm: 'HS256', expiresIn: -10 });

    // act & assert
    expect(verifyToken(expired, SECRET)).toBeUndefined();
  });

  it('rejects an unsigned token that claims alg "none"', () => {
    // arrange
    const forged = `${base64url({ alg: 'none', typ: 'JWT' })}.${base64url({ sub: USER_ID })}.`;

    // act & assert
    expect(verifyToken(forged, SECRET)).toBeUndefined();
  });

  it('rejects a token signed with an algorithm other than HS256', () => {
    // arrange
    const hs512 = jwt.sign({}, SECRET, { subject: USER_ID, algorithm: 'HS512' });

    // act & assert
    expect(verifyToken(hs512, SECRET)).toBeUndefined();
  });

  it('rejects a token with no subject', () => {
    // arrange
    const noSubject = jwt.sign({}, SECRET, { algorithm: 'HS256' });

    // act & assert
    expect(verifyToken(noSubject, SECRET)).toBeUndefined();
  });

  it.each(['', 'not-a-token', 'a.b.c'])('returns undefined for garbage %j', (garbage) => {
    // arrange & act & assert
    expect(verifyToken(garbage, SECRET)).toBeUndefined();
  });
});
