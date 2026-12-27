import type { Bucket } from '../contract/index.js';

/** Points for the exact bucket and for a neighbouring bucket. Fixed by the brief. */
export const POINTS_EXACT = 10;
export const POINTS_NEXT_BUCKET = 3;

/** Highest run total that still falls in each bucket, in ascending order. */
const BUCKET_ORDER: readonly Bucket[] = ['0-5', '6-10', '11+'];
const LOW_BUCKET_MAX_RUNS = 5;
const MID_BUCKET_MAX_RUNS = 10;

/** Maps an over's total runs (extras included) to its prediction bucket. */
export function classifyRuns(runs: number): Bucket {
  if (!Number.isInteger(runs) || runs < 0) {
    throw new RangeError(`Runs must be a non-negative integer, got ${runs}`);
  }
  if (runs <= LOW_BUCKET_MAX_RUNS) {
    return '0-5';
  }
  return runs <= MID_BUCKET_MAX_RUNS ? '6-10' : '11+';
}

/** 10 points for the right bucket, 3 for the bucket either side of it, otherwise 0. */
export function scorePrediction(predicted: Bucket, actual: Bucket): number {
  const distance = Math.abs(BUCKET_ORDER.indexOf(predicted) - BUCKET_ORDER.indexOf(actual));
  if (distance === 0) {
    return POINTS_EXACT;
  }
  return distance === 1 ? POINTS_NEXT_BUCKET : 0;
}

export type Settlement = { status: 'settled'; points: number } | { status: 'void' };

/**
 * Decides the outcome of one prediction. `overRuns` is `undefined` when the over was
 * never bowled, for example because the innings ended first. That voids the prediction
 * rather than scoring it as a wrong guess.
 */
export function settlePrediction(predicted: Bucket, overRuns: number | undefined): Settlement {
  if (overRuns === undefined) {
    return { status: 'void' };
  }
  return { status: 'settled', points: scorePrediction(predicted, classifyRuns(overRuns)) };
}
