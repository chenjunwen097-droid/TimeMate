import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import type { CachedCouple } from '@/couples/offlineCouple';

import { AuthSession, AuthUser } from './types';

export const AUTH_STORAGE_KEY = 'timemate.auth.session.v1';
export const AUTH_USER_CACHE_KEY = 'timemate.auth.user.v1';
export const AUTH_COUPLE_CACHE_KEY = 'timemate.auth.couple.v1';
const secureOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED,
};

let webSession: AuthSession | null = null;
let webUserCache: AuthUser | null = null;
let webCoupleCache: CachedCouple | null = null;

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
      webUserCache = null;
      webCoupleCache = null;
      try {
        globalThis.localStorage?.removeItem(AUTH_STORAGE_KEY);
        globalThis.localStorage?.removeItem(AUTH_USER_CACHE_KEY);
        globalThis.localStorage?.removeItem(AUTH_COUPLE_CACHE_KEY);
      } catch {
        // Ignore web storage removal errors.
      }
      return;
    }
    await SecureStore.deleteItemAsync(AUTH_STORAGE_KEY, secureOptions);
    try {
      await SecureStore.deleteItemAsync(AUTH_USER_CACHE_KEY, secureOptions);
      await SecureStore.deleteItemAsync(AUTH_COUPLE_CACHE_KEY, secureOptions);
    } catch {
      // Ignore user cache deletion errors so logout never stalls on legacy keys.
    }
  },

  async loadUserCache(): Promise<AuthUser | null> {
    if (Platform.OS === 'web') {
      try {
        const serialized = globalThis.localStorage?.getItem(AUTH_USER_CACHE_KEY);
        if (serialized) {
          const parsed: unknown = JSON.parse(serialized);
          if (parsed && typeof parsed === 'object' && 'id' in parsed && 'email' in parsed) {
            webUserCache = parsed as AuthUser;
            return webUserCache;
          }
        }
      } catch {
        // Ignore corrupt web cache.
      }
      return webUserCache;
    }
    try {
      const serialized = await SecureStore.getItemAsync(AUTH_USER_CACHE_KEY);
      if (!serialized) return null;
      const parsed: unknown = JSON.parse(serialized);
      return parsed && typeof parsed === 'object' && 'id' in parsed ? (parsed as AuthUser) : null;
    } catch {
      return null;
    }
  },

  async loadCoupleCache(): Promise<CachedCouple | null> {
    if (Platform.OS === 'web') {
      try {
        const serialized = globalThis.localStorage?.getItem(AUTH_COUPLE_CACHE_KEY);
        if (serialized) {
          const parsed: unknown = JSON.parse(serialized);
          if (
            parsed &&
            typeof parsed === 'object' &&
            'userId' in parsed &&
            'couple' in parsed
          ) {
            webCoupleCache = parsed as CachedCouple;
            return webCoupleCache;
          }
        }
      } catch {
        // Ignore corrupt web cache.
      }
      return webCoupleCache;
    }
    try {
      const serialized = await SecureStore.getItemAsync(AUTH_COUPLE_CACHE_KEY);
      if (!serialized) return null;
      const parsed: unknown = JSON.parse(serialized);
      return parsed && typeof parsed === 'object' && 'userId' in parsed
        ? (parsed as CachedCouple)
        : null;
    } catch {
      return null;
    }
  },

  async saveCoupleCache(cached: CachedCouple | null): Promise<void> {
    if (Platform.OS === 'web') {
      webCoupleCache = cached;
      try {
        if (cached) {
          globalThis.localStorage?.setItem(
            AUTH_COUPLE_CACHE_KEY,
            JSON.stringify(cached),
          );
        } else {
          globalThis.localStorage?.removeItem(AUTH_COUPLE_CACHE_KEY);
        }
      } catch {
        // Ignore web storage write errors.
      }
      return;
    }
    try {
      if (cached) {
        await SecureStore.setItemAsync(
          AUTH_COUPLE_CACHE_KEY,
          JSON.stringify(cached),
          secureOptions,
        );
      } else {
        await SecureStore.deleteItemAsync(AUTH_COUPLE_CACHE_KEY, secureOptions);
      }
    } catch {
      // Optional couple cache must never fail pairing persistence.
    }
  },

  async saveUserCache(user: AuthUser): Promise<void> {
    if (Platform.OS === 'web') {
      webUserCache = user;
      try {
        globalThis.localStorage?.setItem(AUTH_USER_CACHE_KEY, JSON.stringify(user));
      } catch {
        // Ignore web storage write errors.
      }
      return;
    }
    try {
      await SecureStore.setItemAsync(AUTH_USER_CACHE_KEY, JSON.stringify(user), secureOptions);
    } catch {
      // Optional user cache must never fail auth persistence.
    }
  },
};
