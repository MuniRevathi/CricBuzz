import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { AuthResponse, User } from '../../../shared/types';
import { clearSession, loadSession, saveSession } from '../data-sources/storage';

export interface AuthState {
  token?: string;
  user?: User;
}

const initialState: AuthState = loadSession() ?? {};

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    signedIn(_state, action: PayloadAction<AuthResponse>) {
      saveSession(action.payload);
      return { token: action.payload.token, user: action.payload.user };
    },
    signedOut() {
      clearSession();
      return {};
    },
  },
});

export const { signedIn, signedOut } = authSlice.actions;
export const authReducer = authSlice.reducer;

export const selectAuth = (state: { auth: AuthState }): AuthState => state.auth;
