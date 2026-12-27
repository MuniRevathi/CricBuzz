import { useSelector } from 'react-redux';
import type { ConnectionStatus } from '../../../../shared/services';
import type { Ball } from '../../../../shared/types';
import { ballDescription, ballLabel, inningsLabel } from '../../../../shared/utils';
import { selectLiveMatch } from '../../state/slice';
import styles from './LiveScoreboard.module.css';

const CONNECTION_LABELS: Record<ConnectionStatus, string> = {
  connecting: 'Connecting',
  live: 'Live',
  reconnecting: 'Reconnecting',
  offline: 'Offline',
};

const toneOf = (ball: Ball): string => {
  if (ball.wicket) {
    return styles.wicket ?? '';
  }
  if (!ball.legal) {
    return styles.extra ?? '';
  }
  return ball.runs >= 4 ? (styles.boundary ?? '') : '';
};

function ConnectionBadge({ status }: { status: ConnectionStatus }) {
  return (
    <span className={`${styles.badge} ${status === 'live' ? styles.isLive : ''}`}>
      <span className={styles.dot} aria-hidden="true" />
      {CONNECTION_LABELS[status]}
    </span>
  );
}

/** Every delivery of the over in play, so fans can read the over at a glance. */
function ThisOver({ balls, latest }: { balls: Ball[]; latest: Ball }) {
  const over = balls.filter((ball) => ball.innings === latest.innings && ball.over === latest.over);
  const runs = over.reduce((total, ball) => total + ball.runs, 0);
  return (
    <div className={styles.thisOver}>
      <span className={styles.thisOverLabel}>This over</span>
      <ol className={styles.thisOverBalls} aria-label={`This over: ${runs} runs so far`}>
        {over.map((ball) => (
          <li key={ball.seq} className={`${styles.ballChip} ${toneOf(ball)}`}>
            <span aria-hidden="true">{ballLabel(ball)}</span>
            <span className="visually-hidden">{ballDescription(ball)}</span>
          </li>
        ))}
      </ol>
      <span className={styles.thisOverRuns} aria-hidden="true">
        {runs} run{runs === 1 ? '' : 's'}
      </span>
    </div>
  );
}

/** Runs, wickets, overs and run rate, correct to the latest ball. */
export function LiveScoreboard() {
  const { latest, balls, connection } = useSelector(selectLiveMatch);

  if (latest === undefined) {
    return (
      <section className={styles.root} aria-label="Scoreboard">
        <div className={styles.top}>
          <span className={styles.eyebrow}>Demo match</span>
          <ConnectionBadge status={connection} />
        </div>
        <p className={styles.waiting}>Waiting for the first ball…</p>
      </section>
    );
  }

  const { score } = latest;
  return (
    <section className={styles.root} aria-label="Scoreboard">
      <div className={styles.top}>
        <span className={styles.eyebrow}>{inningsLabel(score.innings)}</span>
        <ConnectionBadge status={connection} />
      </div>
      <div className={styles.body}>
        {/* Polite live region: a screen reader hears each new score without being interrupted. */}
        <p className={styles.score} aria-live="polite" aria-atomic="true">
          <span className={styles.teamBadge}>{score.team}</span>
          <span className={styles.runs}>
            {score.runs}
            <span className={styles.slash}>/</span>
            {score.wickets}
          </span>
          <span className={styles.overs}>{score.overs} ov</span>
        </p>
        <dl className={styles.stats}>
          <div className={styles.stat}>
            <dt>Run rate</dt>
            <dd>{score.runRate.toFixed(2)}</dd>
          </div>
          <div className={styles.stat}>
            <dt>On strike</dt>
            <dd>{latest.batter}</dd>
          </div>
        </dl>
      </div>
      <ThisOver balls={balls} latest={latest} />
    </section>
  );
}
