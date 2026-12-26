import { Platform } from 'react-native';

/**
 * Single source for the backend base URL.
 *
 * EXPO_PUBLIC_API_BASE_URL is inlined at export time; when a web export is
 * produced without it (or a browser serves a stale bundle), the demo site
 * must still be able to log in. On the demo host the API is proxied
 * same-origin under /api/, so the page origin is a safe default that needs
 * no environment variable. Native builds keep requiring explicit config.
 */
export const DEMO_WEB_ORIGIN = 'https://demo.mytimemateapp.com';

export function resolveApiBaseUrl(
  envValue: string | undefined,
  platformOs: string,
  locationOrigin: string | undefined,
  locationHostname: string | undefined,
): string | undefined {
  const configured = envValue?.trim().replace(/\/+$/, '');
  if (configured) return configured;
  if (platformOs === 'web' && locationHostname === 'demo.mytimemateapp.com') {
    return (locationOrigin ?? DEMO_WEB_ORIGIN).replace(/\/+$/, '');
  }
  return undefined;
}

export function getApiBaseUrl(): string | undefined {
  const location =
    typeof globalThis !== 'undefined'
      ? (globalThis as { location?: { origin?: string; hostname?: string } }).location
      : undefined;
  // Direct member access so Expo inlines the value at export time.
  return resolveApiBaseUrl(
    process.env.EXPO_PUBLIC_API_BASE_URL,
    Platform.OS,
    location?.origin,
    location?.hostname,
  );
}
