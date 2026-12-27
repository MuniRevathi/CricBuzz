import { useSelector } from 'react-redux';
import { Avatar, Panel, StatusMessage } from '../../../../shared/components';
import { selectLeaderboard } from '../../state/slice';
import styles from './Leaderboard.module.css';

const VISIBLE_ROWS = 10;
const PODIUM = 3;

interface LeaderboardProps {
  /** Highlights the signed-in fan's row. */
  currentUserId?: string;
}

/** Fans ranked by prediction points. Updates live after every settled over. */
export function Leaderboard({ currentUserId }: LeaderboardProps) {
  const { status, entries } = useSelector(selectLeaderboard);

  return (
    <Panel title="Leaderboard">
      {status === 'loading' && <StatusMessage kind="loading" message="Loading leaderboard…" />}
      {status === 'error' && (
        <StatusMessage kind="error" message="Could not load the leaderboard." />
      )}
      {status === 'ready' && entries.length === 0 && (
        <StatusMessage kind="empty" message="No predictions yet. Make the first one!" />
      )}
      {entries.length > 0 && (
        <ol className={styles.list} aria-label="Fans ranked by points">
          {entries.slice(0, VISIBLE_ROWS).map((entry) => {
            const isMe = entry.userId === currentUserId;
            const podium = entry.rank <= PODIUM ? styles[`rank${entry.rank}`] : '';
            return (
              <li key={entry.userId} className={`${styles.row} ${isMe ? styles.me : ''}`}>
                <span className={`${styles.rank} ${podium}`}>
                  <span className="visually-hidden">Rank </span>
                  {entry.rank}
                </span>
                <Avatar name={entry.name} seed={entry.userId} size="sm" />
                <span className={styles.name}>
                  {entry.name}
                  {isMe && <span className={styles.you}>you</span>}
                </span>
                <span className={styles.points}>
                  {entry.points}
                  <span className={styles.unit}>pts</span>
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </Panel>
  );
}
