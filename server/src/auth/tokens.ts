import jwt from 'jsonwebtoken';

const ALGORITHM = 'HS256';
const TOKEN_LIFETIME = '7d';

/** Signs a login token whose only claim is the user id. The role is never stored in it. */
export function signToken(userId: string, secret: string): string {
  return jwt.sign({}, secret, {
    subject: userId,
    algorithm: ALGORITHM,
    expiresIn: TOKEN_LIFETIME,
  });
}

/**
 * Returns the user id from a valid token, or `undefined` for anything else.
 * Only HS256 is accepted, which rules out "alg: none" and algorithm-swap forgeries.
 */
export function verifyToken(token: string, secret: string): string | undefined {
  try {
    const payload = jwt.verify(token, secret, { algorithms: [ALGORITHM] });
    if (typeof payload === 'string') {
      return undefined;
    }
    return typeof payload.sub === 'string' && payload.sub !== '' ? payload.sub : undefined;
  } catch {
    return undefined;
  }
}
