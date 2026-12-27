import type { Ball } from '../types';

export interface BallSequencer {
  /** Highest contiguous seq delivered so far: the replay cursor. */
  cursor: () => number;
  /** Feed one ball from the socket or from a catch-up request. */
  accept: (ball: Ball) => void;
}

/**
 * Turns an unreliable stream into an ordered one. Each seq is delivered once, in order:
 * duplicates are dropped, and a gap triggers `fetchMissing`, whose balls fill the hole
 * before anything newer is delivered.
 */
export function createBallSequencer(
  startSeq: number,
  onBall: (ball: Ball) => void,
  fetchMissing: (since: number) => Promise<Ball[]>,
): BallSequencer {
  let cursor = startSeq;
  let catchingUp = false;

  const deliver = (ball: Ball): void => {
    if (ball.seq === cursor + 1) {
      cursor = ball.seq;
      onBall(ball);
    }
  };

  const catchUp = async (): Promise<void> => {
    if (catchingUp) {
      return;
    }
    catchingUp = true;
    try {
      (await fetchMissing(cursor)).forEach(deliver);
    } finally {
      catchingUp = false;
    }
  };

  return {
    cursor: () => cursor,
    accept: (ball) => {
      if (ball.seq <= cursor) {
        return;
      }
      if (ball.seq > cursor + 1) {
        void catchUp();
        return;
      }
      deliver(ball);
    },
  };
}
