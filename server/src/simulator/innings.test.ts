import { describe, expect, it } from 'vitest';
import type { Ball } from '../contract/index.js';
import {
  isInningsOver,
  playDelivery,
  restoreInnings,
  startInnings,
  teamForInnings,
  type InningsState,
} from './innings.js';
import type { Outcome } from './outcomes.js';
import { rosterFor } from './rosters.js';

const run = (batRuns: number): Outcome => ({
  kind: 'run',
  legal: true,
  batRuns,
  extras: 0,
  wicket: false,
});
const wide: Outcome = { kind: 'wide', legal: false, batRuns: 0, extras: 1, wicket: false };
const noBallFour: Outcome = { kind: 'no-ball', legal: false, batRuns: 4, extras: 1, wicket: false };
const wicket: Outcome = { kind: 'wicket', legal: true, batRuns: 0, extras: 0, wicket: true };

const play = (outcomes: Outcome[], start = startInnings(1, 'HYD')) => {
  const balls: Omit<Ball, 'seq'>[] = [];
  let state = start;
  for (const outcome of outcomes) {
    const result = playDelivery(state, outcome, 'demo');
    balls.push(result.ball);
    state = result.next;
  }
  return { balls, state };
};

describe('teamForInnings', () => {
  it('alternates the two teams and keeps alternating across rounds', () => {
    // arrange & act & assert
    expect([1, 2, 3, 4].map(teamForInnings)).toEqual(['HYD', 'MUM', 'HYD', 'MUM']);
  });
});

describe('startInnings', () => {
  it('opens with two batters at the crease and a zero score', () => {
    // arrange & act
    const state = startInnings(3, 'HYD');

    // assert
    expect(state).toMatchObject({ strikerIdx: 0, nonStrikerIdx: 1, nextBatterIdx: 2 });
    expect(state.score).toMatchObject({ innings: 3, team: 'HYD', runs: 0, overs: '0.0' });
  });
});

describe('playDelivery', () => {
  it('builds the first legal ball at over 1, ball 1 with the opener as batter', () => {
    // arrange
    const state = startInnings(1, 'HYD');

    // act
    const { ball } = playDelivery(state, run(4), 'demo');

    // assert
    expect(ball).toMatchObject({
      matchId: 'demo',
      innings: 1,
      over: 1,
      ball: 1,
      legal: true,
      kind: 'run',
      runs: 4,
      extras: 0,
      wicket: false,
      batter: rosterFor('HYD')[0],
    });
    expect(ball.score).toMatchObject({ runs: 4, legalBalls: 1, overs: '0.1', runRate: 24 });
  });

  it('keeps the same striker after an even number of runs', () => {
    // arrange & act
    const { next } = playDelivery(startInnings(1, 'HYD'), run(2), 'demo');

    // assert
    expect(next).toMatchObject({ strikerIdx: 0, nonStrikerIdx: 1 });
  });

  it('swaps the batters after an odd number of runs', () => {
    // arrange & act
    const { next } = playDelivery(startInnings(1, 'HYD'), run(1), 'demo');

    // assert
    expect(next).toMatchObject({ strikerIdx: 1, nonStrikerIdx: 0 });
  });

  it('swaps the batters at the end of an over', () => {
    // arrange & act
    const { state } = play(Array.from({ length: 6 }, () => run(0)));

    // assert
    expect(state).toMatchObject({ strikerIdx: 1, nonStrikerIdx: 0 });
    expect(state.score.overs).toBe('1.0');
  });

  it('swaps twice, so ends up unchanged, for a single off the last ball of an over', () => {
    // arrange & act
    const { state } = play([...Array.from({ length: 5 }, () => run(0)), run(1)]);

    // assert
    expect(state).toMatchObject({ strikerIdx: 0, nonStrikerIdx: 1 });
  });

  it('credits the dismissed batter with the wicket and brings in the next one', () => {
    // arrange & act
    const { ball, next } = playDelivery(startInnings(1, 'HYD'), wicket, 'demo');

    // assert
    expect(ball).toMatchObject({ wicket: true, kind: 'wicket', batter: rosterFor('HYD')[0] });
    expect(next).toMatchObject({ strikerIdx: 2, nonStrikerIdx: 1, nextBatterIdx: 3 });
    expect(next.score.wickets).toBe(1);
  });

  it('records a wide as an extra that does not advance the over or move the batters', () => {
    // arrange & act
    const { ball, next } = playDelivery(startInnings(1, 'HYD'), wide, 'demo');

    // assert
    expect(ball).toMatchObject({
      legal: false,
      kind: 'wide',
      runs: 1,
      extras: 1,
      over: 1,
      ball: 0,
    });
    expect(next.score).toMatchObject({ runs: 1, legalBalls: 0, overs: '0.0' });
    expect(next).toMatchObject({ strikerIdx: 0, nonStrikerIdx: 1 });
  });

  it('adds both the extra and the bat runs for a no-ball hit for four', () => {
    // arrange & act
    const { ball, next } = playDelivery(startInnings(1, 'HYD'), noBallFour, 'demo');

    // assert
    expect(ball).toMatchObject({ legal: false, kind: 'no-ball', runs: 5, extras: 1 });
    expect(next.score).toMatchObject({ runs: 5, legalBalls: 0 });
  });

  it('puts a wide bowled after a completed over into the next over', () => {
    // arrange
    const sixDots = Array.from({ length: 6 }, () => run(0));

    // act
    const { balls } = play([...sixDots, wide]);

    // assert
    expect(balls.at(-1)).toMatchObject({ over: 2, ball: 0 });
  });

  it('does not change the state it was given', () => {
    // arrange
    const start = startInnings(1, 'HYD');
    const snapshot = structuredClone(start);

    // act
    playDelivery(start, run(1), 'demo');

    // assert
    expect(start).toEqual(snapshot);
  });
});

describe('isInningsOver', () => {
  const withScore = (overrides: Partial<InningsState['score']>): InningsState => {
    const start = startInnings(1, 'HYD');
    return { ...start, score: { ...start.score, ...overrides } };
  };

  it('is false at the start', () => {
    // arrange & act & assert
    expect(isInningsOver(startInnings(1, 'HYD'), 5)).toBe(false);
  });

  it('is true once ten wickets have fallen', () => {
    // arrange & act & assert
    expect(isInningsOver(withScore({ wickets: 10 }), 5)).toBe(true);
    expect(isInningsOver(withScore({ wickets: 9 }), 5)).toBe(false);
  });

  it('is true once the last legal ball of the last over is bowled', () => {
    // arrange & act & assert
    expect(isInningsOver(withScore({ legalBalls: 30 }), 5)).toBe(true);
    expect(isInningsOver(withScore({ legalBalls: 29 }), 5)).toBe(false);
  });
});

describe('restoreInnings', () => {
  it('rebuilds exactly the state that playing the deliveries produced', () => {
    // arrange
    const outcomes = [
      run(1),
      wide,
      run(4),
      wicket,
      run(0),
      noBallFour,
      run(1),
      run(6),
      wicket,
      run(2),
    ];
    const { balls, state } = play(outcomes);
    const stored = balls.map((ball, index) => ({ ...ball, seq: index + 1 }));

    // act
    const restored = restoreInnings(1, stored);

    // assert
    expect(restored).toEqual(state);
  });

  it('starts a fresh innings when there are no balls', () => {
    // arrange & act & assert
    expect(restoreInnings(2, [])).toEqual(startInnings(2, 'MUM'));
  });
});
