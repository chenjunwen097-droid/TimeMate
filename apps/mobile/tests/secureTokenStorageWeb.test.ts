import { describe, expect, it, jest } from '@jest/globals';

jest.mock('expo-secure-store', () => ({}));

import { createSecureTokenStorage } from '../src/transport/secureTokenStorage';

describe('Web authentication token storage', () => {
  it('keeps a session in shared in-memory storage for the current page', async () => {
    const firstStorage = createSecureTokenStorage('web');
    const secondStorage = createSecureTokenStorage('web');
    const tokens = {
      accessToken: 'test-access-token',
      refreshToken: 'test-refresh-token',
    };

    await firstStorage.clearTokens();
    await firstStorage.setTokens(tokens);
    expect(await secondStorage.getTokens()).toEqual(tokens);

    await secondStorage.clearTokens();
    expect(await firstStorage.getTokens()).toBeNull();
  });
});
