import type { Ball, PredictionWindow } from '../types';

const BALLS_PER_OVER = 6;
const MAX_WICKETS = 10;

/** True once ten wickets have fallen or the last legal ball of the last over is bowled. */
export const isInningsOver = (ball: Ball, maxOvers: number): boolean =>
  ball.score.wickets >= MAX_WICKETS || ball.score.legalBalls >= maxOvers * BALLS_PER_OVER;

/**
 * The over open for predictions after this ball: the one after the over in play.
 * Mirrors the server's rule, which remains the authority when a prediction is submitted.
 */
export function windowAfter(latest: Ball | undefined, maxOvers: number): PredictionWindow {
  if (latest === undefined) {
    return { innings: 1, over: 1 };
  }
  if (isInningsOver(latest, maxOvers) || latest.over >= maxOvers) {
    return { innings: latest.innings + 1, over: 1 };
  }
  return { innings: latest.innings, over: latest.over + 1 };
}

/** A short label for the ball-by-ball feed: "4", "W", "Wd", "Nb+4", "•". */
export function ballLabel(ball: Ball): string {
  if (ball.wicket) {
    return 'W';
  }
  if (ball.kind === 'wide') {
    return 'Wd';
  }
  if (ball.kind === 'no-ball') {
    const batRuns = ball.runs - ball.extras;
    return batRuns > 0 ? `Nb+${batRuns}` : 'Nb';
  }
  return ball.runs === 0 ? '•' : String(ball.runs);
}

/** How a screen reader should hear the same ball. */
export function ballDescription(ball: Ball): string {
  if (ball.wicket) {
    return `wicket, ${ball.batter} out`;
  }
  if (ball.kind === 'wide') {
    return `wide, ${ball.runs} extra`;
  }
  if (ball.kind === 'no-ball') {
    return `no-ball, ${ball.runs} runs`;
  }
  if (ball.runs === 0) {
    return `dot ball to ${ball.batter}`;
  }
  return `${ball.runs} run${ball.runs === 1 ? '' : 's'} to ${ball.batter}`;
}

/**
 * Scorecard notation, matching the server: the 3rd ball of the 4th over is "3.3", and a
 * wide or no-ball takes the number of the ball being attempted ("3.4" before the 4th ball).
 */
export function deliveryLabel(ball: Pick<Ball, 'over' | 'ball' | 'legal'>): string {
  const ballNumber = ball.legal ? ball.ball : ball.ball + 1;
  return `${ball.over - 1}.${ballNumber}`;
}
