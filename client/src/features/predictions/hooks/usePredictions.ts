import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from '../../../shared/services';
import type { Bucket, Prediction, PredictionWindow } from '../../../shared/types';
import { fetchMyPredictions, submitPrediction } from '../data-sources/api';

export interface UsePredictions {
  /** The fan's prediction for the open over, if they made one. */
  current?: Prediction;
  /** Settled or voided predictions, newest first. */
  results: Prediction[];
  pending?: Bucket;
  error?: string;
  choose: (bucket: Bucket) => Promise<void>;
}

/** Loads the fan's predictions, refreshes them after each settled over, and submits new ones. */
export function usePredictions(
  matchId: string,
  window: PredictionWindow,
  token: string | undefined,
  refreshKey: number,
): UsePredictions {
  const [mine, setMine] = useState<Prediction[]>([]);
  const [pending, setPending] = useState<Bucket>();
  const [error, setError] = useState<string>();

  const reload = useCallback(async () => {
    if (token !== undefined) {
      setMine(await fetchMyPredictions(matchId, token).catch(() => []));
    }
  }, [matchId, token]);

  useEffect(() => {
    if (token === undefined) {
      return undefined;
    }
    let active = true;
    fetchMyPredictions(matchId, token).then(
      (list) => active && setMine(list),
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [matchId, token, refreshKey]);

  const choose = async (bucket: Bucket) => {
    if (token === undefined) {
      return;
    }
    setPending(bucket);
    setError(undefined);
    try {
      const prediction = await submitPrediction(matchId, token, { ...window, bucket });
      setMine((list) => [prediction, ...list]);
    } catch (caught) {
      setError(errorMessage(caught));
      void reload();
    } finally {
      setPending(undefined);
    }
  };

  const visible = token === undefined ? [] : mine;
  return {
    current: visible.find((p) => p.innings === window.innings && p.over === window.over),
    results: visible.filter((p) => p.status !== 'pending'),
    pending,
    error,
    choose,
  };
}
