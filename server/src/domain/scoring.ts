import type { Ball, Score } from '../contract/index.js';
import { BALLS_PER_OVER, formatOvers } from './overs.js';

/** The part of a delivery that changes the scoreboard. */
export type Delivery = Pick<Ball, 'legal' | 'runs' | 'wicket'>;

const RUN_RATE_DECIMALS = 100;

/** Runs per over, to two decimal places. Returns 0 before any legal ball is bowled. */
export function calculateRunRate(runs: number, legalBalls: number): number {
  if (legalBalls === 0) {
    return 0;
  }
  const runsPerOver = (runs * BALLS_PER_OVER) / legalBalls;
  return Math.round(runsPerOver * RUN_RATE_DECIMALS) / RUN_RATE_DECIMALS;
}

/** The scoreboard at the start of an innings. */
export function initialScore(innings: number, team: string): Score {
  return { innings, team, runs: 0, wickets: 0, overs: formatOvers(0), legalBalls: 0, runRate: 0 };
}

/**
 * The scoreboard after one more delivery. Returns a new object and leaves the input alone.
 * `runs` on a delivery already includes extras, so a wide adds its runs but not a legal ball.
 */
export function applyDelivery(score: Score, delivery: Delivery): Score {
  const runs = score.runs + delivery.runs;
  const legalBalls = score.legalBalls + (delivery.legal ? 1 : 0);
  return {
    ...score,
    runs,
    wickets: score.wickets + (delivery.wicket ? 1 : 0),
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: calculateRunRate(runs, legalBalls),
  };
}
