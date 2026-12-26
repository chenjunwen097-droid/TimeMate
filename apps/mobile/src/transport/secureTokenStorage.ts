import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { AuthTokens } from '../contracts/api';
import type { TokenStorage } from './apiClient';

const TOKENS_KEY = 'timemate.auth.tokens';
let pendingWrite: Promise<void> = Promise.resolve();

function writeTokens(write: () => Promise<void>): Promise<void> {
  const result = pendingWrite.then(write);
  pendingWrite = result.catch(() => {});
  return result;
}

// expo-secure-store has no web implementation (empty stub): calling it on
// web throws, which broke demo-site login after a successful auth response.
// Web falls back to localStorage, same pattern as ThemeProvider.
const isWeb = Platform.OS === 'web';

async function getRaw(): Promise<string | null> {
  if (isWeb) {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(TOKENS_KEY) : null;
  }
  return SecureStore.getItemAsync(TOKENS_KEY);
}

async function setRaw(value: string): Promise<void> {
  if (isWeb) {
    if (typeof localStorage !== 'undefined') localStorage.setItem(TOKENS_KEY, value);
    return;
  }
  await SecureStore.setItemAsync(TOKENS_KEY, value);
}

async function deleteRaw(): Promise<void> {
  if (isWeb) {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(TOKENS_KEY);
    return;
  }
  await SecureStore.deleteItemAsync(TOKENS_KEY);
}

/**
 * Persists authenticated user tokens in `expo-secure-store`
 * (localStorage on web, where SecureStore is unavailable).
 * Never used for guest sandbox state.
 */
export function createSecureTokenStorage(): TokenStorage {
  return {
    getTokens: async () => {
      try {
        await pendingWrite;
        const raw = await getRaw();
        return raw ? (JSON.parse(raw) as AuthTokens) : null;
      } catch {
        return null;
      }
    },
    setTokens: async (tokens) => {
      await writeTokens(() => setRaw(JSON.stringify(tokens)));
    },
    clearTokens: async () => {
      await writeTokens(deleteRaw);
    },
  };
}
