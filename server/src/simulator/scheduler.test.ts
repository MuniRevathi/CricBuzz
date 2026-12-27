import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '../logger.js';
import { startScheduler } from './scheduler.js';

vi.mock('../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const INTERVAL = 2500;

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(logger.error).mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('startScheduler', () => {
  it('plays the first ball immediately, so a cold start is live at once', async () => {
    // arrange
    const step = vi.fn().mockResolvedValue(undefined);

    // act
    const scheduler = startScheduler(step, INTERVAL);

    // assert
    expect(step).toHaveBeenCalledTimes(1);
    await scheduler.stop();
  });

  it('plays the next ball one interval later and not before', async () => {
    // arrange
    const step = vi.fn().mockResolvedValue(undefined);
    const scheduler = startScheduler(step, INTERVAL);

    // act
    await vi.advanceTimersByTimeAsync(INTERVAL - 1);
    const beforeInterval = step.mock.calls.length;
    await vi.advanceTimersByTimeAsync(1);

    // assert
    expect(beforeInterval).toBe(1);
    expect(step).toHaveBeenCalledTimes(2);
    await scheduler.stop();
  });

  it('keeps playing for as long as it runs', async () => {
    // arrange
    const step = vi.fn().mockResolvedValue(undefined);
    const scheduler = startScheduler(step, INTERVAL);

    // act
    await vi.advanceTimersByTimeAsync(INTERVAL * 10);

    // assert
    expect(step).toHaveBeenCalledTimes(11);
    await scheduler.stop();
  });

  it('carries on after a failed step and logs the failure', async () => {
    // arrange
    const step = vi
      .fn()
      .mockRejectedValueOnce(new Error('database down'))
      .mockResolvedValue(undefined);
    const scheduler = startScheduler(step, INTERVAL);

    // act
    await vi.advanceTimersByTimeAsync(INTERVAL);

    // assert
    expect(step).toHaveBeenCalledTimes(2);
    expect(logger.error).toHaveBeenCalledWith('Simulated ball failed', { error: 'database down' });
    await scheduler.stop();
  });

  it('never starts a step while the previous one is still running', async () => {
    // arrange
    let finishFirst: () => void = () => undefined;
    const step = vi
      .fn()
      .mockImplementationOnce(() => new Promise<void>((resolve) => (finishFirst = resolve)))
      .mockResolvedValue(undefined);
    const scheduler = startScheduler(step, INTERVAL);

    // act: a long time passes with the first step still unfinished
    await vi.advanceTimersByTimeAsync(INTERVAL * 5);
    const whileStuck = step.mock.calls.length;
    finishFirst();
    await vi.advanceTimersByTimeAsync(INTERVAL);

    // assert
    expect(whileStuck).toBe(1);
    expect(step).toHaveBeenCalledTimes(2);
    await scheduler.stop();
  });

  it('stops playing once stopped', async () => {
    // arrange
    const step = vi.fn().mockResolvedValue(undefined);
    const scheduler = startScheduler(step, INTERVAL);
    await vi.advanceTimersByTimeAsync(INTERVAL);

    // act
    await scheduler.stop();
    await vi.advanceTimersByTimeAsync(INTERVAL * 5);

    // assert
    expect(step).toHaveBeenCalledTimes(2);
  });

  it('does not schedule another ball when stopped while a step is still running', async () => {
    // arrange
    let finish: () => void = () => undefined;
    const step = vi
      .fn()
      .mockImplementation(() => new Promise<void>((resolve) => (finish = resolve)));
    const scheduler = startScheduler(step, INTERVAL);
    const stopping = scheduler.stop();

    // act: the running step finishes after stop was requested
    finish();
    await stopping;
    await vi.advanceTimersByTimeAsync(INTERVAL * 5);

    // assert
    expect(step).toHaveBeenCalledTimes(1);
  });

  it('waits for the step in progress before stop resolves, and can be stopped twice', async () => {
    // arrange
    let finish: () => void = () => undefined;
    const step = vi
      .fn()
      .mockImplementation(() => new Promise<void>((resolve) => (finish = resolve)));
    const scheduler = startScheduler(step, INTERVAL);
    let stopped = false;

    // act
    const stopping = scheduler.stop().then(() => {
      stopped = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    const resolvedEarly = stopped;
    finish();
    await stopping;

    // assert
    expect(resolvedEarly).toBe(false);
    expect(stopped).toBe(true);
    await expect(scheduler.stop()).resolves.toBeUndefined();
  });
});
