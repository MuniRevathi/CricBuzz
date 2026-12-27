import { endpoints } from '../../../shared/constants';
import { apiRequest } from '../../../shared/services';
import type { ChatMessage } from '../../../shared/types';

export async function fetchChat(matchId: string): Promise<ChatMessage[]> {
  const result = await apiRequest<{ messages: ChatMessage[] }>(endpoints.chat(matchId));
  return result.messages;
}

export async function sendChat(matchId: string, token: string, text: string): Promise<ChatMessage> {
  const result = await apiRequest<{ message: ChatMessage }>(endpoints.chat(matchId), {
    method: 'POST',
    body: { text },
    token,
  });
  return result.message;
}
