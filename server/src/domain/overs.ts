/** Legal deliveries in a complete over. */
export const BALLS_PER_OVER = 6;

const assertLegalBallCount = (legalBalls: number): void => {
  if (!Number.isInteger(legalBalls) || legalBalls < 0) {
    throw new RangeError(`Legal ball count must be a non-negative integer, got ${legalBalls}`);
  }
};

/** Formats a legal-ball count as cricket overs: 23 legal balls is "3.5". */
export function formatOvers(legalBalls: number): string {
  assertLegalBallCount(legalBalls);
  const completedOvers = Math.floor(legalBalls / BALLS_PER_OVER);
  const ballsInCurrentOver = legalBalls % BALLS_PER_OVER;
  return `${completedOvers}.${ballsInCurrentOver}`;
}

export interface DeliveryPosition {
  /** One-based over the delivery belongs to. */
  over: number;
  /**
   * Legal balls bowled in that over once this delivery is counted. A wide or no-ball does
   * not advance it, so it carries the number of legal balls already bowled (0 at the start).
   */
  ball: number;
}

/**
 * Where the next delivery falls, given how many legal balls came before it.
 * An illegal delivery bowled after a completed over belongs to the next over.
 */
export function deliveryPosition(legalBallsBefore: number, legal: boolean): DeliveryPosition {
  assertLegalBallCount(legalBallsBefore);
  const over = Math.floor(legalBallsBefore / BALLS_PER_OVER) + 1;
  const legalBallsInOver = legalBallsBefore % BALLS_PER_OVER;
  return { over, ball: legal ? legalBallsInOver + 1 : legalBallsInOver };
}

/**
 * Scorecard notation for a delivery, the way Cricbuzz and ESPNcricinfo show it: the 3rd
 * ball of the 4th over is "3.3". A wide or no-ball takes the number of the ball being
 * attempted, so the extra before the 4th ball is "3.4", followed by the legal "3.4".
 */
export function deliveryLabel(delivery: { over: number; ball: number; legal: boolean }): string {
  const ballNumber = delivery.legal ? delivery.ball : delivery.ball + 1;
  return `${delivery.over - 1}.${ballNumber}`;
}
