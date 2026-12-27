import type { Pool } from 'pg';
import type { Ball } from '../contract/index.js';
import { appendBall, getLatestBall, listInningsBalls } from '../db/repositories/index.js';
import { logger } from '../logger.js';
import {
  isInningsOver,
  playDelivery,
  restoreInnings,
  startInnings,
  teamForInnings,
  type InningsState,
} from './innings.js';
import { pickOutcome } from './outcomes.js';

type SimulatorDb = Pick<Pool, 'connect' | 'query'>;

export type BallListener = (ball: Ball) => void;

export interface MatchSimulatorOptions {
  matchId: string;
  /** Overs per innings. */
  maxOvers: number;
  /** Source of rolls in [0, 1). Defaults to `Math.random`; tests pass a scripted one. */
  random?: () => number;
}

export interface MatchSimulator {
  /** Plays and stores one delivery. Calls made together run one after another. */
  step: () => Promise<Ball>;
  /** Called with every stored ball, after it is committed. Returns an unsubscribe function. */
  subscribe: (listener: BallListener) => () => void;
}

const FIRST_INNINGS = 1;

/** Where the match stands, rebuilt from the database so a restart carries on seamlessly. */
async function loadState(db: SimulatorDb, matchId: string): Promise<InningsState> {
  const latest = await getLatestBall(db, matchId);
  if (latest === undefined) {
    return startInnings(FIRST_INNINGS, teamForInnings(FIRST_INNINGS));
  }
  return restoreInnings(latest.innings, await listInningsBalls(db, matchId, latest.innings));
}

/**
 * Drives one match. The innings counter only ever goes up, so predictions and replay stay
 * unambiguous even though the demo match loops forever.
 */
export async function createMatchSimulator(
  db: SimulatorDb,
  { matchId, maxOvers, random = Math.random }: MatchSimulatorOptions,
): Promise<MatchSimulator> {
  let state = await loadState(db, matchId);
  const listeners = new Set<BallListener>();

  const notify = (ball: Ball): void => {
    for (const listener of [...listeners]) {
      try {
        listener(ball);
      } catch (error) {
        // A faulty listener must never stop the feed or starve the listeners after it.
        logger.error('Ball listener failed', {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  };

  const play = async (): Promise<Ball> => {
    const innings = isInningsOver(state, maxOvers)
      ? startInnings(state.score.innings + 1, teamForInnings(state.score.innings + 1))
      : state;
    const { ball, next } = playDelivery(innings, pickOutcome(random()), matchId);
    const stored = await appendBall(db, ball);
    // Only move on once the ball is safely stored, so a failure does not skip a delivery.
    state = next;
    notify(stored);
    return stored;
  };

  let queue: Promise<unknown> = Promise.resolve();
  const step = (): Promise<Ball> => {
    const result = queue.then(play);
    queue = result.catch(() => undefined);
    return result;
  };

  const subscribe = (listener: BallListener): (() => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };

  return { step, subscribe };
}
