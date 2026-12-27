import { endpoints } from '../../../shared/constants';
import { apiRequest } from '../../../shared/services';
import type { AskResponse } from '../../../shared/types';

export async function askMatch(matchId: string, question: string): Promise<string> {
  const result = await apiRequest<AskResponse>(endpoints.ask(matchId), {
    method: 'POST',
    body: { question },
  });
  return result.answer;
}
