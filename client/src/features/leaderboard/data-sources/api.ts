import { endpoints } from '../../../shared/constants';
import { apiRequest } from '../../../shared/services';
import type { LeaderboardEntry } from '../../../shared/types';

export async function fetchLeaderboard(matchId: string): Promise<LeaderboardEntry[]> {
  const result = await apiRequest<{ leaderboard: LeaderboardEntry[] }>(
    endpoints.leaderboard(matchId),
  );
  return result.leaderboard;
}
