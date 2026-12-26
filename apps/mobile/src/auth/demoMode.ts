import type { AccessTier } from './permissions';

/**
 * Web demo build only: EXPO_PUBLIC_DEMO_REQUIRE_LOGIN=1 makes the demo
 * behave like a signed-in mobile session — no guest sandbox entry.
 * Mobile builds never set this flag, so guest cold-start is unchanged.
 */
export function demoRequireLogin(
  env?: Record<string, string | undefined>,
): boolean {
  // Direct member access so Expo/Metro inlines the value at bundle time.
  const value = env
    ? env.EXPO_PUBLIC_DEMO_REQUIRE_LOGIN
    : process.env.EXPO_PUBLIC_DEMO_REQUIRE_LOGIN;
  return value?.trim() === '1';
}

const AUTH_PATHS = ['/login', '/register', '/forgot-password'];

export function shouldRedirectGuestToLogin(
  requireLogin: boolean,
  tier: AccessTier,
  pathname: string | null,
): boolean {
  if (!requireLogin || tier !== 'guest' || !pathname) return false;
  return !AUTH_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
