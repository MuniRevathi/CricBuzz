const API_PREFIX = '/api';
const SOCKET_PATH = '/ws';

const matchPath = (matchId: string): string =>
  `${API_PREFIX}/matches/${encodeURIComponent(matchId)}`;

/**
 * Every path in the required API contract, in one place.
 * Paths are fixed by the brief and must not be renamed.
 */
export const endpoints = Object.freeze({
  health: `${API_PREFIX}/health`,
  signup: `${API_PREFIX}/auth/signup`,
  login: `${API_PREFIX}/auth/login`,
  matches: `${API_PREFIX}/matches`,
  balls: (matchId: string, since: number): string => `${matchPath(matchId)}/balls?since=${since}`,
  predictions: (matchId: string): string => `${matchPath(matchId)}/predictions`,
  leaderboard: (matchId: string): string => `${matchPath(matchId)}/leaderboard`,
  chat: (matchId: string): string => `${matchPath(matchId)}/chat`,
  ask: (matchId: string): string => `${matchPath(matchId)}/ask`,
  simulate: (matchId: string): string => `${matchPath(matchId)}/simulate`,
  socket: (matchId: string, since: number): string =>
    `${SOCKET_PATH}?matchId=${encodeURIComponent(matchId)}&since=${since}`,
});
