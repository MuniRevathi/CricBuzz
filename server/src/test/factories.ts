import type { Ball } from '../contract/index.js';

/** A valid legal delivery. Override only the fields a test cares about. */
export function makeBall(overrides: Partial<Ball> = {}): Ball {
  return {
    matchId: 'demo',
    seq: 1,
    innings: 1,
    over: 1,
    ball: 1,
    legal: true,
    kind: 'run',
    runs: 4,
    extras: 0,
    wicket: false,
    batter: 'Arjun Rao',
    score: {
      innings: 1,
      team: 'HYD',
      runs: 4,
      wickets: 0,
      overs: '0.1',
      legalBalls: 1,
      runRate: 24,
    },
    ...overrides,
  };
}
