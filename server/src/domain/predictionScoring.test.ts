import { describe, expect, it } from 'vitest';
import type { Bucket } from '../contract/index.js';
import { classifyRuns, scorePrediction, settlePrediction } from './predictionScoring.js';

describe('classifyRuns', () => {
  it.each([
    [0, '0-5'],
    [5, '0-5'],
    [6, '6-10'],
    [10, '6-10'],
    [11, '11+'],
    [36, '11+'],
  ] as const)('puts %i runs in bucket %s', (runs, expected) => {
    // arrange & act & assert
    expect(classifyRuns(runs)).toBe(expected);
  });

  it.each([-1, 2.5, Number.NaN, Number.POSITIVE_INFINITY])('rejects %s runs', (runs) => {
    // arrange & act & assert
    expect(() => classifyRuns(runs)).toThrow(RangeError);
  });
});

describe('scorePrediction', () => {
  it.each(['0-5', '6-10', '11+'] as const)('awards 10 for the right bucket %s', (bucket) => {
    // arrange & act & assert
    expect(scorePrediction(bucket, bucket)).toBe(10);
  });

  it.each<[Bucket, Bucket]>([
    ['0-5', '6-10'],
    ['6-10', '0-5'],
    ['6-10', '11+'],
    ['11+', '6-10'],
  ])('awards 3 when %s was predicted and %s was the result (next bucket)', (guess, actual) => {
    // arrange & act & assert
    expect(scorePrediction(guess, actual)).toBe(3);
  });

  it.each<[Bucket, Bucket]>([
    ['0-5', '11+'],
    ['11+', '0-5'],
  ])('awards 0 when %s was predicted and %s was the result (two buckets away)', (guess, actual) => {
    // arrange & act & assert
    expect(scorePrediction(guess, actual)).toBe(0);
  });
});

describe('settlePrediction', () => {
  it('settles an exact match for 10 points', () => {
    // arrange & act & assert
    expect(settlePrediction('6-10', 8)).toEqual({ status: 'settled', points: 10 });
  });

  it('settles a neighbouring bucket for 3 points', () => {
    // arrange & act & assert
    expect(settlePrediction('0-5', 8)).toEqual({ status: 'settled', points: 3 });
  });

  it('settles a wrong guess for 0 points', () => {
    // arrange & act & assert
    expect(settlePrediction('0-5', 12)).toEqual({ status: 'settled', points: 0 });
  });

  it('settles a genuine zero-run over as the 0-5 bucket', () => {
    // arrange & act & assert
    expect(settlePrediction('0-5', 0)).toEqual({ status: 'settled', points: 10 });
  });

  it('voids the prediction, with no points, when the over was never bowled', () => {
    // arrange & act
    const result = settlePrediction('6-10', undefined);

    // assert
    expect(result).toEqual({ status: 'void' });
    expect(result).not.toHaveProperty('points');
  });
});
