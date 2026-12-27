import type { AuthResponse } from '../../../shared/types';

const STORAGE_KEY = 'krikbuzz.session';

/** The saved session, or `undefined` when there is none or it is unreadable. */
export function loadSession(): AuthResponse | undefined {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw == null) {
      return undefined;
    }
    const parsed = JSON.parse(raw) as Partial<AuthResponse>;
    return typeof parsed.token === 'string' && parsed.user !== undefined
      ? { token: parsed.token, user: parsed.user }
      : undefined;
  } catch {
    return undefined;
  }
}

export function saveSession(session: AuthResponse): void {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
}

export function clearSession(): void {
  window.localStorage.removeItem(STORAGE_KEY);
}
