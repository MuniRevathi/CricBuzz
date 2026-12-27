import { endpoints } from '../../../shared/constants';
import { apiRequest } from '../../../shared/services';
import type { AuthResponse } from '../../../shared/types';

export const signup = (email: string, password: string, name: string): Promise<AuthResponse> =>
  apiRequest<AuthResponse>(endpoints.signup, { method: 'POST', body: { email, password, name } });

export const login = (email: string, password: string): Promise<AuthResponse> =>
  apiRequest<AuthResponse>(endpoints.login, { method: 'POST', body: { email, password } });
