import * as SecureStore from 'expo-secure-store';
import type { AuthTokens } from '../contracts/api';
import type { TokenStorage } from './apiClient';

const TOKENS_KEY = 'timemate.auth.tokens';
let pendingWrite: Promise<void> = Promise.resolve();

function writeTokens(write: () => Promise<void>): Promise<void> {
  const result = pendingWrite.then(write);
  pendingWrite = result.catch(() => {});
  return result;
}

/**
 * Persists authenticated user tokens in `expo-secure-store`.
 * Never used for guest sandbox state.
 */
export function createSecureTokenStorage(): TokenStorage {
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
