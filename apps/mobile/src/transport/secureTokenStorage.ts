import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { AuthTokens } from '../contracts/api';
import type { TokenStorage } from './apiClient';

const TOKENS_KEY = 'timemate.auth.tokens';
let pendingWrite: Promise<void> = Promise.resolve();
let webTokens: AuthTokens | null = null;

const webTokenStorage: TokenStorage = {
  getTokens: async () => (webTokens ? { ...webTokens } : null),
  setTokens: async (tokens) => {
    webTokens = { ...tokens };
  },
  clearTokens: async () => {
    webTokens = null;
  },
};

function writeTokens(write: () => Promise<void>): Promise<void> {
  const result = pendingWrite.then(write);
  pendingWrite = result.catch(() => {});
  return result;
}

/**
 * Uses SecureStore on native. Web previews keep tokens in memory for the
 * current page only because expo-secure-store has no Web implementation.
 * Never used for guest sandbox state or persisted to browser storage.
 */
export function createSecureTokenStorage(platform: typeof Platform.OS = Platform.OS): TokenStorage {
  if (platform === 'web') {
    return webTokenStorage;
  }

  return {
    getTokens: async () => {
      try {
        await pendingWrite;
        const raw = await SecureStore.getItemAsync(TOKENS_KEY);
        return raw ? (JSON.parse(raw) as AuthTokens) : null;
      } catch {
        return null;
      }
    },
    setTokens: async (tokens) => {
      await writeTokens(() => SecureStore.setItemAsync(TOKENS_KEY, JSON.stringify(tokens)));
    },
    clearTokens: async () => {
      await writeTokens(() => SecureStore.deleteItemAsync(TOKENS_KEY));
    },
  };
}
