import { Platform } from 'react-native';

import { registerPushDevice, unregisterPushDevice } from '@/api/push';
import type { AuthenticatedRequest } from '@/api/client';

import { getJPushRegistrationId, requestNotificationPermission } from './jpushBridge';

export type PushRegistrationResult =
  | { status: 'registered'; registrationId: string }
  | { status: 'permission-denied' }
  | { status: 'unavailable' }
  | { status: 'failed' };

export interface PushRegistrationDeps {
  platform?: string;
  requestPermission?: () => Promise<boolean>;
  getRegistrationId?: () => Promise<string | null>;
}

/**
 * After login: ask notification permission, read the JPush
 * registration_id from the native module, report it to the backend.
 * Best-effort by design: push must never block entering the app.
 */
export async function ensurePushRegistration(
  request: AuthenticatedRequest,
  deps: PushRegistrationDeps = {},
): Promise<PushRegistrationResult> {
  const platform = deps.platform ?? Platform.OS;
  if (platform !== 'android') return { status: 'unavailable' };
  const requestPermission = deps.requestPermission ?? requestNotificationPermission;
  const getRegistrationId = deps.getRegistrationId ?? getJPushRegistrationId;
  try {
    if (!(await requestPermission())) return { status: 'permission-denied' };
    const registrationId = await getRegistrationId();
    if (!registrationId) return { status: 'unavailable' };
    await registerPushDevice(request, registrationId);
    return { status: 'registered', registrationId };
  } catch {
    return { status: 'failed' };
  }
}

/** On logout: detach this phone from the account before tokens are cleared. */
export async function removePushRegistration(
  request: AuthenticatedRequest,
  deps: Pick<PushRegistrationDeps, 'getRegistrationId'> = {},
): Promise<void> {
  const getRegistrationId = deps.getRegistrationId ?? getJPushRegistrationId;
  try {
    const registrationId = await getRegistrationId();
    if (registrationId) {
      await unregisterPushDevice(request, registrationId);
    }
  } catch {
    // Best-effort: backend ownership transfer on next login is the backstop.
  }
}
