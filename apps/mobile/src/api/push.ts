import type { AuthenticatedRequest } from './client';

/**
 * JPush device registry + notification click routing.
 * Extras come from the backend push layer; only whitelisted in-app
 * routes are ever navigated to (a push payload must not be able to
 * open arbitrary URLs or the private-vent surface).
 */

export interface PushDeviceResponse {
  id: string;
  registration_id: string;
  platform: string;
  enabled: boolean;
}

export function registerPushDevice(
  request: AuthenticatedRequest,
  registrationId: string,
) {
  return request<PushDeviceResponse>('/api/v1/push/devices', {
    method: 'POST',
    body: JSON.stringify({ registration_id: registrationId, platform: 'android' }),
  });
}

export function unregisterPushDevice(
  request: AuthenticatedRequest,
  registrationId: string,
) {
  return request<void>(
    `/api/v1/push/devices/${encodeURIComponent(registrationId)}`,
    { method: 'DELETE' },
  );
}

const ROUTE_BY_KIND: Record<string, string> = {
  chat: '/conversation',
  capsule: '/emotion/capsule',
  miss: '/doll/light',
  status: '/',
  doll_state: '/doll/light',
};

export function parsePushRoute(extras: unknown): string | null {
  if (!extras || typeof extras !== 'object') return null;
  const kind = (extras as { kind?: unknown }).kind;
  if (typeof kind !== 'string') return null;
  const route = ROUTE_BY_KIND[kind];
  if (!route) return null;
  const supplied = (extras as { route?: unknown }).route;
  if (supplied !== undefined && supplied !== route) return null;
  return route;
}
