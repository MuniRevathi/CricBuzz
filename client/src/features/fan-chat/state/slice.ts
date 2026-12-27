import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { ChatMessage } from '../../../shared/types';

const CHAT_LIMIT = 100;

export interface ChatState {
  status: 'loading' | 'ready' | 'error';
  messages: ChatMessage[];
}

const initialState: ChatState = { status: 'loading', messages: [] };

const chatSlice = createSlice({
  name: 'chat',
  initialState,
  reducers: {
    chatLoaded(state, action: PayloadAction<ChatMessage[]>) {
      state.status = 'ready';
      state.messages = action.payload;
    },
    chatFailed(state) {
      state.status = 'error';
    },
    messageReceived(state, action: PayloadAction<ChatMessage>) {
      // The sender also gets its own message back over the socket; keep one copy.
      if (state.messages.some((message) => message.id === action.payload.id)) {
        return;
      }
      state.messages.push(action.payload);
      if (state.messages.length > CHAT_LIMIT) {
        state.messages.splice(0, state.messages.length - CHAT_LIMIT);
      }
    },
  },
});

export const { chatLoaded, chatFailed, messageReceived } = chatSlice.actions;
export const chatReducer = chatSlice.reducer;

export const selectChat = (state: { chat: ChatState }): ChatState => state.chat;
