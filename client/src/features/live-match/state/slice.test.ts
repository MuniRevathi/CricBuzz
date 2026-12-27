import { describe, expect, it } from 'vitest';
import type { Ball, Match } from '../../../shared/types';
import {
  ballReceived,
  commentaryReceived,
  keepRecentMatches,
  liveMatchReducer,
  loaded,
} from './slice';

const ball = (seq: number, commentary?: string): Ball =>
  ({ seq, innings: 1, over: 1, ball: seq, legal: true, commentary }) as Ball;

const match = { id: 'demo', seq: 2, maxOvers: 5 } as Match;

const start = () =>
  liveMatchReducer(undefined, loaded({ match, aiEnabled: true, balls: [ball(1), ball(2)] }));

describe('liveMatch slice', () => {
  it('loads the match and its recent balls', () => {
    // arrange & act
    const state = start();

    // assert
    expect(state).toMatchObject({ status: 'ready', maxOvers: 5, aiEnabled: true });
    expect(state.latest?.seq).toBe(2);
  });

  it('appends a new ball and ignores one it already has', () => {
    // arrange
    const state = start();

    // act
    const next = [ball(3), ball(3), ball(2)].reduce(
      (s, b) => liveMatchReducer(s, ballReceived(b)),
      state,
    );

    // assert
    expect(next.balls.map((b) => b.seq)).toEqual([1, 2, 3]);
  });

  it('upgrades a template line to the AI line', () => {
    // arrange
    const state = liveMatchReducer(
      start(),
      commentaryReceived({ seq: 2, commentary: 'Template', source: 'template' }),
    );

    // act
    const next = liveMatchReducer(
      state,
      commentaryReceived({ seq: 2, commentary: 'AI line', source: 'ai' }),
    );

    // assert
    expect(next.balls[1]).toMatchObject({ commentary: 'AI line', commentarySource: 'ai' });
  });

  it('never replaces an AI line with a late template', () => {
    // arrange
    const state = liveMatchReducer(
      start(),
      commentaryReceived({ seq: 2, commentary: 'AI line', source: 'ai' }),
    );

    // act
    const next = liveMatchReducer(
      state,
      commentaryReceived({ seq: 2, commentary: 'Template', source: 'template' }),
    );

    // assert
    expect(next.balls[1]).toMatchObject({ commentary: 'AI line', commentarySource: 'ai' });
  });
});

describe('keepRecentMatches', () => {
  const inInnings = (seq: number, innings: number) => ({ seq, innings }) as Ball;

  it('keeps both innings of the current match and the previous match, from their first ball', () => {
    // arrange: innings 1-2 are match 1, 3-4 match 2, 5-6 match 3
    const balls = [1, 2, 3, 4, 5, 6].flatMap((innings) => [
      inInnings(innings * 10, innings),
      inInnings(innings * 10 + 1, innings),
    ]);

    // act
    const kept = keepRecentMatches(balls);

    // assert: match 3 (in progress) and match 2 survive whole; match 1 is dropped
    expect([...new Set(kept.map((b) => b.innings))]).toEqual([3, 4, 5, 6]);
    expect(kept[0]?.seq).toBe(30);
  });

  it('keeps everything during the first match', () => {
    // arrange
    const balls = [inInnings(1, 1), inInnings(2, 2)];

    // act & assert
    expect(keepRecentMatches(balls)).toEqual(balls);
  });
});
