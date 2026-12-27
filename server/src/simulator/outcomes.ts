import type { BallKind } from '../contract/index.js';

/** What happens on one delivery, before it is placed in an innings. */
export interface Outcome {
  kind: BallKind;
  /** False for a wide or no-ball, which does not use up one of the six balls of the over. */
  legal: boolean;
  /** Runs off the bat. */
  batRuns: number;
  /** Runs that do not come off the bat, such as the one for a wide. */
  extras: number;
  wicket: boolean;
}

interface WeightedOutcome {
  /** Share out of 100. */
  weight: number;
  outcome: Outcome;
}

const bat = (batRuns: number): Outcome => ({
  kind: 'run',
  legal: true,
  batRuns,
  extras: 0,
  wicket: false,
});

/** Ordered so the weights are cumulative. They must add up to 100. */
export const OUTCOME_TABLE: readonly WeightedOutcome[] = [
  { weight: 28, outcome: bat(0) },
  { weight: 28, outcome: bat(1) },
  { weight: 10, outcome: bat(2) },
  { weight: 2, outcome: bat(3) },
  { weight: 14, outcome: bat(4) },
  { weight: 6, outcome: bat(6) },
  { weight: 5, outcome: { kind: 'wide', legal: false, batRuns: 0, extras: 1, wicket: false } },
  { weight: 2, outcome: { kind: 'no-ball', legal: false, batRuns: 0, extras: 1, wicket: false } },
  { weight: 1, outcome: { kind: 'no-ball', legal: false, batRuns: 4, extras: 1, wicket: false } },
  { weight: 4, outcome: { kind: 'wicket', legal: true, batRuns: 0, extras: 0, wicket: true } },
];

const TOTAL_WEIGHT = 100;

/**
 * Chooses an outcome from a roll in [0, 1). The roll comes from the caller, so tests can
 * drive it deterministically and production can pass `Math.random`.
 */
export function pickOutcome(roll: number): Outcome {
  if (!Number.isFinite(roll) || roll < 0 || roll >= 1) {
    throw new RangeError(`Roll must be in [0, 1), got ${roll}`);
  }
  const target = roll * TOTAL_WEIGHT;
  let cumulative = 0;
  for (const entry of OUTCOME_TABLE) {
    cumulative += entry.weight;
    if (target < cumulative) {
      return entry.outcome;
    }
  }
  throw new Error('Outcome weights do not add up to 100');
}
