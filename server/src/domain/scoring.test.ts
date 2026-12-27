import { describe, expect, it } from 'vitest';
import type { Score } from '../contract/index.js';
import { applyDelivery, calculateRunRate, initialScore, type Delivery } from './scoring.js';

const legalRuns = (runs: number): Delivery => ({ legal: true, runs, wicket: false });
const wide = (runs = 1): Delivery => ({ legal: false, runs, wicket: false });
const wicket: Delivery = { legal: true, runs: 0, wicket: true };

const play = (start: Score, deliveries: Delivery[]): Score =>
  deliveries.reduce(applyDelivery, start);

describe('calculateRunRate', () => {
  it('returns 0, not NaN, before any legal ball is bowled', () => {
    // arrange & act & assert
    expect(calculateRunRate(0, 0)).toBe(0);
    expect(calculateRunRate(5, 0)).toBe(0);
  });

  it('returns runs per over', () => {
    // arrange & act & assert
    expect(calculateRunRate(6, 6)).toBe(6);
    expect(calculateRunRate(4, 1)).toBe(24);
    expect(calculateRunRate(7, 4)).toBe(10.5);
  });

  it('rounds to two decimal places', () => {
    // arrange & act & assert
    expect(calculateRunRate(10, 7)).toBe(8.57);
  });
});

describe('initialScore', () => {
  it('starts every counter at zero', () => {
    // arrange & act
    const score = initialScore(2, 'MUM');

    // assert
    expect(score).toEqual({
      innings: 2,
      team: 'MUM',
      runs: 0,
      wickets: 0,
      overs: '0.0',
      legalBalls: 0,
      runRate: 0,
    });
  });
});

describe('applyDelivery', () => {
  it('adds runs and advances the legal-ball count', () => {
    // arrange
    const start = initialScore(1, 'HYD');

    // act
    const score = applyDelivery(start, legalRuns(4));

    // assert
    expect(score).toMatchObject({ runs: 4, legalBalls: 1, overs: '0.1', runRate: 24 });
  });

  it('adds a wide to the total without advancing the legal-ball count', () => {
    // arrange
    const start = play(initialScore(1, 'HYD'), [legalRuns(2)]);

    // act
    const score = applyDelivery(start, wide());

    // assert
    expect(score).toMatchObject({ runs: 3, legalBalls: 1, overs: '0.1' });
  });

  it('adds a no-ball and its runs without advancing the legal-ball count', () => {
    // arrange
    const start = initialScore(1, 'HYD');

    // act
    const score = applyDelivery(start, { legal: false, runs: 5, wicket: false });

    // assert
    expect(score).toMatchObject({ runs: 5, legalBalls: 0, overs: '0.0', runRate: 0 });
  });

  it('counts a wicket and advances the legal-ball count', () => {
    // arrange
    const start = initialScore(1, 'HYD');

    // act
    const score = applyDelivery(start, wicket);

    // assert
    expect(score).toMatchObject({ wickets: 1, runs: 0, legalBalls: 1, overs: '0.1' });
  });

  it('rolls the over counter after six legal balls', () => {
    // arrange
    const sixBalls = Array.from({ length: 6 }, () => legalRuns(1));

    // act
    const score = play(initialScore(1, 'HYD'), sixBalls);

    // assert
    expect(score).toMatchObject({ runs: 6, legalBalls: 6, overs: '1.0', runRate: 6 });
  });

  it('gives the correct total for a mixed sequence', () => {
    // arrange: 4, wide, dot, wicket, six  -> 4 legal balls, 11 runs, 1 wicket
    const deliveries = [legalRuns(4), wide(), legalRuns(0), wicket, legalRuns(6)];

    // act
    const score = play(initialScore(1, 'HYD'), deliveries);

    // assert
    expect(score).toMatchObject({
      runs: 11,
      wickets: 1,
      legalBalls: 4,
      overs: '0.4',
      runRate: 16.5,
    });
  });

  it('does not change the score it was given', () => {
    // arrange
    const start = initialScore(1, 'HYD');
    const snapshot = { ...start };

    // act
    applyDelivery(start, legalRuns(6));

    // assert
    expect(start).toEqual(snapshot);
  });

  it('keeps innings and team from the previous score', () => {
    // arrange
    const start = initialScore(2, 'CHE');

    // act
    const score = applyDelivery(start, legalRuns(1));

    // assert
    expect(score).toMatchObject({ innings: 2, team: 'CHE' });
  });
});
