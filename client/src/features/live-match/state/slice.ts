import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { ConnectionStatus } from '../../../shared/services';
import type { Ball, CommentarySource, Match } from '../../../shared/types';

const DEFAULT_MAX_OVERS = 5;
/** The feed keeps the current match and the one before it; older ones stay on the server. */
const MATCHES_KEPT = 2;

const matchOf = (innings: number): number => Math.ceil(innings / 2);

/** Drops balls from matches older than the last `MATCHES_KEPT`, keeping whole innings. */
export function keepRecentMatches(balls: Ball[]): Ball[] {
  const latest = balls.at(-1);
  if (latest === undefined) {
    return balls;
  }
  const oldestKept = matchOf(latest.innings) - (MATCHES_KEPT - 1);
  return balls.filter((ball) => matchOf(ball.innings) >= oldestKept);
}

export interface LiveMatchState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  error?: string;
  connection: ConnectionStatus;
  maxOvers: number;
  aiEnabled: boolean;
  /** Recent balls, oldest first. */
  balls: Ball[];
  latest?: Ball;
}

const initialState: LiveMatchState = {
  status: 'idle',
  connection: 'connecting',
  maxOvers: DEFAULT_MAX_OVERS,
  aiEnabled: false,
  balls: [],
};

interface LoadedPayload {
  match: Match;
  aiEnabled: boolean;
  balls: Ball[];
}

const liveMatchSlice = createSlice({
  name: 'liveMatch',
  initialState,
  reducers: {
    loadStarted(state) {
      state.status = 'loading';
      state.error = undefined;
    },
    loadFailed(state, action: PayloadAction<string>) {
      state.status = 'error';
      state.error = action.payload;
    },
    loaded(state, action: PayloadAction<LoadedPayload>) {
      const { match, aiEnabled, balls } = action.payload;
      state.status = 'ready';
      state.maxOvers = match.maxOvers ?? DEFAULT_MAX_OVERS;
      state.aiEnabled = aiEnabled;
      state.balls = keepRecentMatches(balls);
      state.latest = balls.at(-1);
    },
    ballReceived(state, action: PayloadAction<Ball>) {
      const ball = action.payload;
      if (state.latest !== undefined && ball.seq <= state.latest.seq) {
        return;
      }
      state.balls.push(ball);
      if (ball.innings !== state.latest?.innings) {
        state.balls = keepRecentMatches(state.balls);
      }
      state.latest = ball;
    },
    commentaryReceived(
      state,
      action: PayloadAction<{ seq: number; commentary: string; source: CommentarySource }>,
    ) {
      const target = state.balls.find((ball) => ball.seq === action.payload.seq);
      // Never downgrade: a late template must not replace an AI line already shown.
      if (
        target === undefined ||
        (target.commentarySource === 'ai' && action.payload.source !== 'ai')
      ) {
        return;
      }
      target.commentary = action.payload.commentary;
      target.commentarySource = action.payload.source;
    },
    connectionChanged(state, action: PayloadAction<ConnectionStatus>) {
      state.connection = action.payload;
    },
  },
});

export const {
  loadStarted,
  loadFailed,
  loaded,
  ballReceived,
  commentaryReceived,
  connectionChanged,
} = liveMatchSlice.actions;
export const liveMatchReducer = liveMatchSlice.reducer;

export const selectLiveMatch = (state: { liveMatch: LiveMatchState }): LiveMatchState =>
  state.liveMatch;
