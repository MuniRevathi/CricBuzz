import { Link } from 'react-router-dom';
import { Panel, StatusMessage } from '../../../../shared/components';
import type { Bucket, Prediction, PredictionWindow } from '../../../../shared/types';
import { inningsLabel } from '../../../../shared/utils';
import { usePredictions } from '../../hooks/usePredictions';
import styles from './PredictionCard.module.css';

const BUCKETS: readonly { bucket: Bucket; hint: string }[] = [
  { bucket: '0-5', hint: 'Quiet over' },
  { bucket: '6-10', hint: 'Steady' },
  { bucket: '11+', hint: 'Big over' },
];
const RECENT_RESULTS = 3;
const POINTS_EXACT = 10;

interface PredictionCardProps {
  matchId: string;
  window: PredictionWindow;
  /** Undefined when signed out. */
  token?: string;
  /** Changes whenever predictions may have been settled, to refresh the results. */
  refreshKey: number;
  /** Innings now being played, to label a window that is in the next innings. */
  currentInnings?: number;
}

function BucketPicker({
  current,
  pending,
  onChoose,
}: {
  current?: Prediction;
  pending?: Bucket;
  onChoose: (bucket: Bucket) => void;
}) {
  return (
    <div className={styles.buckets} role="group" aria-label="Runs in the next over">
      {BUCKETS.map(({ bucket, hint }) => {
        const chosen = current?.bucket === bucket;
        return (
          <button
            key={bucket}
            type="button"
            className={`${styles.bucket} ${chosen ? styles.chosen : ''}`}
            aria-pressed={chosen}
            disabled={current !== undefined || pending !== undefined}
            onClick={() => onChoose(bucket)}
          >
            <span className={styles.range}>{pending === bucket ? '…' : bucket}</span>
            <span className={styles.hint}>{hint}</span>
          </button>
        );
      })}
    </div>
  );
}

function RecentResults({ results }: { results: Prediction[] }) {
  if (results.length === 0) {
    return null;
  }
  return (
    <div className={styles.results}>
      <p className={styles.resultsTitle}>Your recent results</p>
      <ul className={styles.resultList} aria-label="Your recent results">
        {results.slice(0, RECENT_RESULTS).map((p) => {
          const points = p.points ?? 0;
          const tone = points === POINTS_EXACT ? styles.exact : points > 0 ? styles.near : '';
          return (
            <li key={`${p.innings}-${p.over}`} className={styles.result}>
              <span>
                <strong>{p.bucket}</strong>{' '}
                <span className={styles.resultWhere}>
                  · {inningsLabel(p.innings)}, over {p.over}
                </span>
              </span>
              <span className={`${styles.points} ${tone}`}>
                {p.status === 'void' ? 'Void' : `+${points}`}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Pick the runs bucket for the next over. Locks when that over's first ball is bowled. */
export function PredictionCard({
  matchId,
  window,
  token,
  refreshKey,
  currentInnings,
}: PredictionCardProps) {
  const { current, results, pending, error, choose } = usePredictions(
    matchId,
    window,
    token,
    refreshKey,
  );
  const nextInnings = currentInnings !== undefined && window.innings > currentInnings;

  return (
    <Panel title="Predict the next over">
      <p className={styles.eyebrow}>
        {inningsLabel(window.innings)} · Over {window.over}
        {nextInnings ? ' · next innings' : ''}
      </p>
      <p className={styles.question}>How many runs will it go for?</p>
      {token === undefined ? (
        <div className={styles.signin}>
          <span>Sign in to predict and climb the leaderboard.</span>
          <Link to="/auth" className="btn btn-primary">
            Sign in
          </Link>
        </div>
      ) : (
        <BucketPicker
          current={current}
          pending={pending}
          onChoose={(bucket) => void choose(bucket)}
        />
      )}
      {current !== undefined ? (
        <p className={styles.locked} role="status">
          Locked in <strong>{current.bucket}</strong>. Scored when the over ends.
        </p>
      ) : (
        <p className={styles.rules}>10 points for the right range, 3 for the one next to it.</p>
      )}
      {error !== undefined && <StatusMessage kind="error" message={error} />}
      <RecentResults results={results} />
    </Panel>
  );
}
