import { endpoints } from '../../../shared/constants';
import { apiRequest } from '../../../shared/services';
import type { Bucket, Prediction } from '../../../shared/types';

export interface NewPrediction {
  innings: number;
  over: number;
  bucket: Bucket;
}

export async function submitPrediction(
  matchId: string,
  token: string,
  prediction: NewPrediction,
): Promise<Prediction> {
  const result = await apiRequest<{ prediction: Prediction }>(endpoints.predictions(matchId), {
    method: 'POST',
    body: prediction,
    token,
  });
  return result.prediction;
}

export async function fetchMyPredictions(matchId: string, token: string): Promise<Prediction[]> {
  const result = await apiRequest<{ predictions: Prediction[] }>(endpoints.predictions(matchId), {
    token,
  });
  return result.predictions;
}
