import { describe, expect, it } from 'vitest';
import { endpoints } from './endpoints';

describe('endpoints', () => {
  it('exposes the fixed contract paths verbatim', () => {
    // arrange & act & assert
    expect(endpoints.health).toBe('/api/health');
    expect(endpoints.signup).toBe('/api/auth/signup');
    expect(endpoints.login).toBe('/api/auth/login');
    expect(endpoints.matches).toBe('/api/matches');
  });

  it('builds per-match paths', () => {
    // arrange
    const matchId = 'demo';

    // act & assert
    expect(endpoints.balls(matchId, 12)).toBe('/api/matches/demo/balls?since=12');
    expect(endpoints.predictions(matchId)).toBe('/api/matches/demo/predictions');
    expect(endpoints.leaderboard(matchId)).toBe('/api/matches/demo/leaderboard');
    expect(endpoints.chat(matchId)).toBe('/api/matches/demo/chat');
    expect(endpoints.ask(matchId)).toBe('/api/matches/demo/ask');
    expect(endpoints.simulate(matchId)).toBe('/api/matches/demo/simulate');
  });

  it('builds the WebSocket path with the replay cursor', () => {
    // arrange & act & assert
    expect(endpoints.socket('demo', 0)).toBe('/ws?matchId=demo&since=0');
    expect(endpoints.socket('demo', 57)).toBe('/ws?matchId=demo&since=57');
  });

  it('encodes a match id that contains reserved characters', () => {
    // arrange
    const matchId = 'a/b c';

    // act & assert
    expect(endpoints.predictions(matchId)).toBe('/api/matches/a%2Fb%20c/predictions');
    expect(endpoints.socket(matchId, 1)).toBe('/ws?matchId=a%2Fb%20c&since=1');
  });

  it('is frozen so a path cannot be changed at runtime', () => {
    // arrange & act & assert
    expect(Object.isFrozen(endpoints)).toBe(true);
  });
});
