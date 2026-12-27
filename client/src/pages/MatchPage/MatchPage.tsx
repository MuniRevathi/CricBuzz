import { useSelector } from 'react-redux';
import { AdminControls } from '../../features/admin';
import { AskPanel } from '../../features/ask-match';
import { useAuth } from '../../features/auth';
import { ChatPanel } from '../../features/fan-chat';
import { Leaderboard } from '../../features/leaderboard';
import { BallFeed, LiveScoreboard, selectLiveMatch } from '../../features/live-match';
import { PredictionCard } from '../../features/predictions';
import { StatusMessage } from '../../shared/components';
import { windowAfter } from '../../shared/utils';
import styles from './MatchPage.module.css';
import { useMatchFeed } from './useMatchFeed';

/** The fixed, always-live match the simulator drives. */
const MATCH_ID = 'demo';

/** The match centre: scoreboard, feed, predictions, leaderboard, chat and Ask the match. */
export function MatchPage() {
  const { token, user, isAdmin } = useAuth();
  const { status, error, latest, maxOvers } = useSelector(selectLiveMatch);
  const { settledCount, retry } = useMatchFeed(MATCH_ID);

  if (status === 'error') {
    return (
      <div className={styles.center}>
        <StatusMessage
          kind="error"
          message={`Could not load the match. ${error ?? ''}`}
          onRetry={retry}
        />
      </div>
    );
  }
  if (status !== 'ready') {
    return (
      <div className={styles.center}>
        <StatusMessage kind="loading" message="Loading the live match…" />
      </div>
    );
  }

  return (
    <div className={styles.layout}>
      <div className={styles.scoreboard}>
        <LiveScoreboard />
      </div>
      <div className={styles.main}>
        <BallFeed />
        <ChatPanel matchId={MATCH_ID} token={token} currentUserId={user?.id} />
      </div>
      <div className={styles.side}>
        <PredictionCard
          matchId={MATCH_ID}
          window={windowAfter(latest, maxOvers)}
          token={token}
          refreshKey={settledCount}
          currentInnings={latest?.innings}
        />
        <Leaderboard currentUserId={user?.id} />
        <AskPanel matchId={MATCH_ID} />
        {isAdmin && token !== undefined && <AdminControls matchId={MATCH_ID} token={token} />}
      </div>
    </div>
  );
}
