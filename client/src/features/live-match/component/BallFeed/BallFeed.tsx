import { useSelector } from 'react-redux';
import { Panel, StatusMessage } from '../../../../shared/components';
import type { Ball } from '../../../../shared/types';
import { ballDescription, ballLabel, deliveryLabel, inningsLabel } from '../../../../shared/utils';
import { selectLiveMatch } from '../../state/slice';
import styles from './BallFeed.module.css';

interface InningsGroup {
  innings: number;
  /** Newest first. */
  balls: Ball[];
}

const toneOf = (ball: Ball): string => {
  if (ball.wicket) {
    return styles.wicket ?? '';
  }
  if (ball.runs >= 4 && ball.kind === 'run') {
    return styles.boundary ?? '';
  }
  return ball.legal ? '' : (styles.extra ?? '');
};

/** Splits the feed into innings, newest innings and newest ball first. */
function groupByInnings(balls: Ball[]): InningsGroup[] {
  const groups = new Map<number, Ball[]>();
  for (const ball of balls) {
    groups.set(ball.innings, [...(groups.get(ball.innings) ?? []), ball]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => b - a)
    .map(([innings, list]) => ({ innings, balls: [...list].reverse() }));
}

/** The line for one ball. When the AI line replaces the instant one, it fades in. */
function CommentaryText({ ball }: { ball: Ball }) {
  const isAi = ball.commentarySource === 'ai';
  return (
    <span key={ball.commentary} className={`${styles.text} ${isAi ? styles.aiText : ''}`}>
      {ball.commentary ?? `${ball.batter}…`}
    </span>
  );
}

function InningsSection({ group, isCurrent }: { group: InningsGroup; isCurrent: boolean }) {
  const latest = group.balls[0];
  if (latest === undefined) {
    return null;
  }
  const { score } = latest;
  const headingId = `innings-${group.innings}`;
  return (
    <section className={styles.innings} aria-labelledby={headingId}>
      <h3 id={headingId} className={styles.inningsHeader}>
        <span className={styles.inningsTitle}>
          <span className={styles.team}>{score.team}</span>
          {inningsLabel(group.innings)}
        </span>
        <span className={styles.inningsScore}>
          {score.runs}/{score.wickets}{' '}
          <span className={styles.inningsOvers}>({score.overs} ov)</span>
          {!isCurrent && <span className={styles.final}>Innings over</span>}
        </span>
      </h3>
      <ol className={styles.list}>
        {group.balls.map((ball) => (
          <li key={ball.seq} className={styles.row}>
            <span className={styles.over}>{deliveryLabel(ball)}</span>
            <span className={`${styles.chip} ${toneOf(ball)}`} aria-label={ballDescription(ball)}>
              {ballLabel(ball)}
            </span>
            <CommentaryText ball={ball} />
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Ball-by-ball commentary for the whole match, innings by innings, newest first. */
export function BallFeed() {
  const { balls, status, aiEnabled, latest } = useSelector(selectLiveMatch);
  const groups = groupByInnings(balls);

  return (
    <Panel
      title="Ball by ball"
      className={styles.panel}
      aside={<span className={styles.aiTag}>{aiEnabled ? 'AI commentary' : 'Commentary'}</span>}
    >
      {status === 'ready' && balls.length === 0 && (
        <StatusMessage kind="empty" message="No balls bowled yet. The first one is on its way." />
      )}
      <div className={styles.scroller}>
        {groups.map((group) => (
          <InningsSection
            key={group.innings}
            group={group}
            isCurrent={group.innings === latest?.innings}
          />
        ))}
      </div>
    </Panel>
  );
}
