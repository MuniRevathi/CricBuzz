import { endpoints } from '../../../shared/constants';
import { apiRequest } from '../../../shared/services';
import type { Ball, BallFrame, Match } from '../../../shared/types';

export const fetchMatch = (matchId: string): Promise<{ match: Match; aiEnabled: boolean }> =>
  apiRequest(`${endpoints.matches}/${encodeURIComponent(matchId)}`);

/** Balls after `since`. The frames carry `type: "ball"`, which the feed does not need. */
export async function fetchBallsSince(matchId: string, since: number): Promise<Ball[]> {
  const { balls } = await apiRequest<{ balls: BallFrame[] }>(endpoints.balls(matchId, since));
  return balls.map((frame) => {
    const ball: Partial<BallFrame> = { ...frame };
    delete ball.type;
    return ball as Ball;
  });
}
