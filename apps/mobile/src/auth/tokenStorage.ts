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
    if (Platform.OS === 'web') return webSession;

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
      return;
    }
    await SecureStore.setItemAsync(AUTH_STORAGE_KEY, JSON.stringify(session), secureOptions);
  },

  async clear(): Promise<void> {
    if (Platform.OS === 'web') {
      webSession = null;
      return;
    }
    await SecureStore.deleteItemAsync(AUTH_STORAGE_KEY, secureOptions);
  },
};
