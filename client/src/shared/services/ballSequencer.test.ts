import { describe, expect, it, vi } from 'vitest';
import type { Ball } from '../types';
import { createBallSequencer } from './ballSequencer';

const ball = (seq: number) => ({ seq }) as Ball;
const seqs = (calls: Ball[][]) => calls.map(([b]) => b?.seq);

describe('createBallSequencer', () => {
  it('delivers consecutive balls in order and advances the cursor', () => {
    // arrange
    const onBall = vi.fn();
    const sequencer = createBallSequencer(10, onBall, vi.fn());

    // act
    [11, 12, 13].map(ball).forEach(sequencer.accept);

    // assert
    expect(seqs(onBall.mock.calls)).toEqual([11, 12, 13]);
    expect(sequencer.cursor()).toBe(13);
  });

  it('drops a duplicate or an old ball', () => {
    // arrange
    const onBall = vi.fn();
    const sequencer = createBallSequencer(10, onBall, vi.fn());

    // act
    [11, 11, 9, 12].map(ball).forEach(sequencer.accept);

    // assert
    expect(seqs(onBall.mock.calls)).toEqual([11, 12]);
  });

  it('fills a gap from the server before moving on, never skipping a ball', async () => {
    // arrange
    const onBall = vi.fn();
    const fetchMissing = vi.fn().mockResolvedValue([11, 12, 13].map(ball));
    const sequencer = createBallSequencer(10, onBall, fetchMissing);

    // act: ball 13 arrives first, so 11 and 12 are missing
    sequencer.accept(ball(13));
    await vi.waitFor(() => expect(onBall).toHaveBeenCalledTimes(3));

    // assert
    expect(fetchMissing).toHaveBeenCalledWith(10);
    expect(seqs(onBall.mock.calls)).toEqual([11, 12, 13]);
    expect(sequencer.cursor()).toBe(13);
  });

  it('asks the server only once while a catch-up is already running', async () => {
    // arrange
    let finish: (balls: Ball[]) => void = () => undefined;
    const fetchMissing = vi.fn(() => new Promise<Ball[]>((resolve) => (finish = resolve)));
    const sequencer = createBallSequencer(10, vi.fn(), fetchMissing);

    // act
    sequencer.accept(ball(13));
    sequencer.accept(ball(14));
    finish([]);

    // assert
    expect(fetchMissing).toHaveBeenCalledTimes(1);
  });
});
