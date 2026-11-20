import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { AuthSession } from './types';

export const AUTH_STORAGE_KEY = 'timemate.auth.session.v1';
const secureOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED,
};

let webSession: AuthSession | null = null;

function isAuthSession(value: unknown): value is AuthSession {
  if (!value || typeof value !== 'object') return false;
  const session = value as Partial<AuthSession>;
  return (
    typeof session.accessToken === 'string' &&
    session.accessToken.length > 0 &&
    typeof session.refreshToken === 'string' &&
    session.refreshToken.length > 0
  );
}

export const authSessionStorage = {
  async load(): Promise<AuthSession | null> {
    if (Platform.OS === 'web') {
      try {
        const serialized = globalThis.localStorage?.getItem(AUTH_STORAGE_KEY);
        if (serialized) {
          const parsed: unknown = JSON.parse(serialized);
          if (isAuthSession(parsed)) {
            webSession = parsed;
            return parsed;
          }
        }
      } catch {
        // Fall back to in-memory session when web storage is unavailable.
      }
      return webSession;
    }

    const serialized = await SecureStore.getItemAsync(AUTH_STORAGE_KEY);
    if (!serialized) return null;

    try {
      const parsed: unknown = JSON.parse(serialized);
      return isAuthSession(parsed) ? parsed : null;
    } catch {
      return null;
    }
  },

  async save(session: AuthSession): Promise<void> {
    if (Platform.OS === 'web') {
      webSession = session;
      try {
        globalThis.localStorage?.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
      } catch {
        // Ignore web storage write errors (e.g. private browsing / quota exceeded).
      }
      return;
    }
    await SecureStore.setItemAsync(AUTH_STORAGE_KEY, JSON.stringify(session), secureOptions);
  },

  async clear(): Promise<void> {
    if (Platform.OS === 'web') {
      webSession = null;
      try {
        globalThis.localStorage?.removeItem(AUTH_STORAGE_KEY);
      } catch {
        // Ignore web storage removal errors.
      }
      return;
    }
    await SecureStore.deleteItemAsync(AUTH_STORAGE_KEY, secureOptions);
  },
};
