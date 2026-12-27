import { configureStore } from '@reduxjs/toolkit';
import { authReducer } from '../features/auth';
import { chatReducer } from '../features/fan-chat';
import { leaderboardReducer } from '../features/leaderboard';
import { liveMatchReducer } from '../features/live-match';

export const store = configureStore({
  reducer: {
    auth: authReducer,
    liveMatch: liveMatchReducer,
    leaderboard: leaderboardReducer,
    chat: chatReducer,
  },
});

export type RootState = ReturnType<typeof store.getState>;
