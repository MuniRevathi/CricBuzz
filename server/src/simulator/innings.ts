import type { Ball, Score } from '../contract/index.js';
import { BALLS_PER_OVER, applyDelivery, deliveryPosition, initialScore } from '../domain/index.js';
import type { Outcome } from './outcomes.js';
import { TEAMS, batterAt } from './rosters.js';

const MAX_WICKETS = 10;
const FIRST_OPENER = 0;
const SECOND_OPENER = 1;
const FIRST_IN_RESERVE = 2;

/** A delivery before the database gives it a `seq`. */
export type NewBall = Omit<Ball, 'seq'>;

/** Where an innings stands: the scoreboard plus who is at the crease. */
export interface InningsState {
  score: Score;
  /** Batting-order positions, not names. */
  strikerIdx: number;
  nonStrikerIdx: number;
  nextBatterIdx: number;
}

interface CreaseChange {
  batRuns: number;
  wicket: boolean;
  completesOver: boolean;
}

/** Innings 1 is the first team, innings 2 the second, innings 3 the first again, and so on. */
export function teamForInnings(innings: number): string {
  return TEAMS[(innings - 1) % TEAMS.length] ?? TEAMS[0];
}

export function startInnings(innings: number, team: string): InningsState {
  return {
    score: initialScore(innings, team),
    strikerIdx: FIRST_OPENER,
    nonStrikerIdx: SECOND_OPENER,
    nextBatterIdx: FIRST_IN_RESERVE,
  };
}

/** An innings ends when ten wickets fall or the last legal ball of the last over is bowled. */
export function isInningsOver(state: InningsState, maxOvers: number): boolean {
  return state.score.wickets >= MAX_WICKETS || state.score.legalBalls >= maxOvers * BALLS_PER_OVER;
}

type Crease = Pick<InningsState, 'strikerIdx' | 'nonStrikerIdx' | 'nextBatterIdx'>;

const swapEnds = (crease: Crease): Crease => ({
  ...crease,
  strikerIdx: crease.nonStrikerIdx,
  nonStrikerIdx: crease.strikerIdx,
});

/** Odd runs swap the batters, a wicket brings in a new one, and the end of an over swaps them. */
function advanceCrease(crease: Crease, change: CreaseChange): Crease {
  let next = crease;
  if (change.wicket) {
    next = { ...next, strikerIdx: next.nextBatterIdx, nextBatterIdx: next.nextBatterIdx + 1 };
  } else if (change.batRuns % 2 === 1) {
    next = swapEnds(next);
  }
  return change.completesOver ? swapEnds(next) : next;
}

/** Plays one delivery. Returns the ball to store and the new state, and leaves `state` alone. */
export function playDelivery(
  state: InningsState,
  outcome: Outcome,
  matchId: string,
): { ball: NewBall; next: InningsState } {
  const { score } = state;
  const runs = outcome.batRuns + outcome.extras;
  const position = deliveryPosition(score.legalBalls, outcome.legal);
  const nextScore = applyDelivery(score, { legal: outcome.legal, runs, wicket: outcome.wicket });

  const ball: NewBall = {
    matchId,
    innings: score.innings,
    over: position.over,
    ball: position.ball,
    legal: outcome.legal,
    kind: outcome.kind,
    runs,
    extras: outcome.extras,
    wicket: outcome.wicket,
    batter: batterAt(score.team, state.strikerIdx),
    score: nextScore,
  };
  const crease = advanceCrease(state, {
    batRuns: outcome.batRuns,
    wicket: outcome.wicket,
    completesOver: outcome.legal && nextScore.legalBalls % BALLS_PER_OVER === 0,
  });
  return { ball, next: { ...crease, score: nextScore } };
}

/** Rebuilds an innings from its stored balls, so a restart carries on where it left off. */
export function restoreInnings(innings: number, balls: readonly Ball[]): InningsState {
  const start = startInnings(innings, teamForInnings(innings));
  return balls.reduce<InningsState>((state, ball) => {
    const crease = advanceCrease(state, {
      batRuns: ball.runs - ball.extras,
      wicket: ball.wicket,
      completesOver: ball.legal && ball.score.legalBalls % BALLS_PER_OVER === 0,
    });
    return { ...crease, score: ball.score };
  }, start);
}
