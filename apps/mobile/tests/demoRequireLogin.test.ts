import { describe, expect, test } from '@jest/globals';
import { demoRequireLogin, shouldRedirectGuestToLogin } from '../src/auth/demoMode';

describe('web demo require-login mode', () => {
  test('only enabled by explicit env flag (mobile default unchanged)', () => {
    expect(demoRequireLogin({})).toBe(false);
    expect(demoRequireLogin({ EXPO_PUBLIC_DEMO_REQUIRE_LOGIN: '1' })).toBe(true);
  });
  test('guest cold start redirects to login, auth pages allowed', () => {
    expect(shouldRedirectGuestToLogin(true, 'guest', '/')).toBe(true);
    expect(shouldRedirectGuestToLogin(true, 'guest', '/messages')).toBe(true);
    expect(shouldRedirectGuestToLogin(true, 'guest', '/login')).toBe(false);
    expect(shouldRedirectGuestToLogin(true, 'guest', '/register')).toBe(false);
    expect(shouldRedirectGuestToLogin(true, 'guest', '/forgot-password')).toBe(false);
  });
  test('logged-in unpaired/paired users are not redirected (same as mobile)', () => {
    expect(shouldRedirectGuestToLogin(true, 'unpaired', '/')).toBe(false);
    expect(shouldRedirectGuestToLogin(true, 'paired', '/')).toBe(false);
    expect(shouldRedirectGuestToLogin(false, 'guest', '/')).toBe(false);
  });
});
