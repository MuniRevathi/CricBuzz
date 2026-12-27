import { describe, expect, it } from 'vitest';
import type { Ball } from '../types';
import { ballDescription, ballLabel, deliveryLabel, windowAfter } from './cricket';
import { inningsLabel } from './inningsLabel';

const ball = (overrides: Partial<Ball>): Ball =>
  ({
    matchId: 'demo',
    seq: 1,
    innings: 1,
    over: 1,
    ball: 1,
    legal: true,
    kind: 'run',
    runs: 0,
    extras: 0,
    wicket: false,
    batter: 'Arjun Rao',
    score: {
      innings: 1,
      team: 'HYD',
      runs: 0,
      wickets: 0,
      overs: '0.1',
      legalBalls: 1,
      runRate: 0,
    },
    ...overrides,
  }) as Ball;

describe('deliveryLabel', () => {
  it('uses scorecard notation, giving an extra the number of the ball being attempted', () => {
    // arrange & act & assert
    expect(deliveryLabel({ over: 4, ball: 3, legal: true })).toBe('3.3');
    expect(deliveryLabel({ over: 4, ball: 3, legal: false })).toBe('3.4');
    expect(deliveryLabel({ over: 5, ball: 0, legal: false })).toBe('4.1');
  });
});

describe('ballLabel and ballDescription', () => {
  it.each([
    [ball({ runs: 0 }), '•', 'dot ball to Arjun Rao'],
    [ball({ runs: 1 }), '1', '1 run to Arjun Rao'],
    [ball({ runs: 4 }), '4', '4 runs to Arjun Rao'],
    [ball({ kind: 'wicket', wicket: true }), 'W', 'wicket, Arjun Rao out'],
    [ball({ kind: 'wide', legal: false, runs: 1, extras: 1 }), 'Wd', 'wide, 1 extra'],
    [ball({ kind: 'no-ball', legal: false, runs: 5, extras: 1 }), 'Nb+4', 'no-ball, 5 runs'],
  ])('labels %#', (delivery, label, description) => {
    // arrange & act & assert
    expect(ballLabel(delivery)).toBe(label);
    expect(ballDescription(delivery)).toBe(description);
  });
});

describe('windowAfter', () => {
  it('opens over 1 before any ball is bowled', () => {
    // arrange & act & assert
    expect(windowAfter(undefined, 5)).toEqual({ innings: 1, over: 1 });
  });

  it('opens the over after the one in play', () => {
    // arrange & act & assert
    expect(windowAfter(ball({ over: 3 }), 5)).toEqual({ innings: 1, over: 4 });
  });

  it('opens the next innings during the last over or once the innings is over', () => {
    // arrange
    const lastOver = ball({ over: 5 });
    const allOut = ball({ over: 2, score: { ...ball({}).score, wickets: 10 } });

    // act & assert
    expect(windowAfter(lastOver, 5)).toEqual({ innings: 2, over: 1 });
    expect(windowAfter(allOut, 5)).toEqual({ innings: 2, over: 1 });
  });
});

describe('inningsLabel', () => {
  it('shows the looping innings counter as a numbered match', () => {
    // arrange & act & assert
    expect(inningsLabel(1)).toBe('Match 1 · 1st innings');
    expect(inningsLabel(20)).toBe('Match 10 · 2nd innings');
  });
});
