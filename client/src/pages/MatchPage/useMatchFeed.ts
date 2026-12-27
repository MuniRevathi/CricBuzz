import { useCallback, useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';
import { chatFailed, chatLoaded, fetchChat, messageReceived } from '../../features/fan-chat';
import { fetchLeaderboard, leaderboardFailed, leaderboardLoaded } from '../../features/leaderboard';
import {
  ballReceived,
  commentaryReceived,
  connectionChanged,
  fetchBallsSince,
  fetchMatch,
  loadFailed,
  loadStarted,
  loaded,
} from '../../features/live-match';
import { connectMatchSocket, errorMessage } from '../../shared/services';

/**
 * Balls fetched on first load: enough for two whole matches at the default length
 * (2 innings x 5 overs, with extras). The slice then trims to whole matches.
 */
const INITIAL_HISTORY = 400;

/**
 * Loads the match, then keeps every feature live from one WebSocket. This is the only place
 * that knows how socket frames map onto the features' state.
 * Returns a counter that increases whenever predictions may have been settled.
 */
export function useMatchFeed(matchId: string): { settledCount: number; retry: () => void } {
  const dispatch = useDispatch();
  const [attempt, setAttempt] = useState(0);
  const [settledCount, setSettledCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let socket: { close: () => void } | undefined;

    const start = async () => {
      dispatch(loadStarted());
      try {
        const { match, aiEnabled } = await fetchMatch(matchId);
        const balls = await fetchBallsSince(matchId, Math.max(match.seq - INITIAL_HISTORY, 0));
        if (cancelled) {
          return;
        }
        dispatch(loaded({ match, aiEnabled, balls }));
        socket = connectMatchSocket(matchId, balls.at(-1)?.seq ?? match.seq, {
          onBall: (ball) => dispatch(ballReceived(ball)),
          onStatus: (status) => dispatch(connectionChanged(status)),
          onFrame: (frame) => {
            if (frame.type === 'commentary') {
              dispatch(
                commentaryReceived({
                  seq: frame.seq,
                  commentary: frame.commentary,
                  source: frame.source,
                }),
              );
            } else if (frame.type === 'chat') {
              dispatch(messageReceived(frame.message));
            } else if (frame.type === 'leaderboard') {
              dispatch(leaderboardLoaded(frame.leaderboard));
              setSettledCount((count) => count + 1);
            }
          },
        });
      } catch (error) {
        if (!cancelled) {
          dispatch(loadFailed(errorMessage(error)));
        }
      }
    };

    void start();
    fetchLeaderboard(matchId).then(
      (entries) => dispatch(leaderboardLoaded(entries)),
      () => dispatch(leaderboardFailed()),
    );
    fetchChat(matchId).then(
      (messages) => dispatch(chatLoaded(messages)),
      () => dispatch(chatFailed()),
    );

    return () => {
      cancelled = true;
      socket?.close();
    };
  }, [dispatch, matchId, attempt]);

  const retry = useCallback(() => setAttempt((count) => count + 1), []);
  return { settledCount, retry };
}
