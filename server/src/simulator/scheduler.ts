import { logger } from '../logger.js';

export interface Scheduler {
  /** Stops playing. Resolves once any step already in progress has finished. */
  stop: () => Promise<void>;
}

/**
 * Runs `step` now and then again `intervalMs` after each one finishes, until stopped.
 * Waiting for a step to finish before timing the next means two steps never overlap, and
 * a failed step is logged and retried on the next tick rather than ending the match.
 */
export function startScheduler(step: () => Promise<unknown>, intervalMs: number): Scheduler {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  let inFlight: Promise<void> = Promise.resolve();

  const run = async (): Promise<void> => {
    try {
      await step();
    } catch (error) {
      logger.error('Simulated ball failed', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
    if (!stopped) {
      timer = setTimeout(tick, intervalMs);
    }
  };

  function tick(): void {
    inFlight = run();
  }

  tick();

  return {
    stop: async () => {
      stopped = true;
      clearTimeout(timer);
      await inFlight;
    },
  };
}
