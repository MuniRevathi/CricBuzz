import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { LeaderboardEntry } from '../../../shared/types';

export interface LeaderboardState {
  status: 'loading' | 'ready' | 'error';
  entries: LeaderboardEntry[];
}

const initialState: LeaderboardState = { status: 'loading', entries: [] };

const leaderboardSlice = createSlice({
  name: 'leaderboard',
  initialState,
  reducers: {
    leaderboardLoaded(state, action: PayloadAction<LeaderboardEntry[]>) {
      state.status = 'ready';
      state.entries = action.payload;
    },
    leaderboardFailed(state) {
      state.status = 'error';
    },
  },
});

export const { leaderboardLoaded, leaderboardFailed } = leaderboardSlice.actions;
export const leaderboardReducer = leaderboardSlice.reducer;

export const selectLeaderboard = (state: { leaderboard: LeaderboardState }): LeaderboardState =>
  state.leaderboard;
