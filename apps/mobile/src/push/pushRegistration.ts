import { Platform } from 'react-native';

import type { ApiClient } from '../transport/apiClient';
import { getJPushRegistrationId, requestNotificationPermission } from './jpushBridge';
import { registerPushDevice, unregisterPushDevice } from './pushClient';

export type PushRegistrationResult =
  | { status: 'registered'; registrationId: string; permissionGranted: boolean }
  | { status: 'unavailable'; permissionGranted: boolean; reason: string }
  | { status: 'failed'; permissionGranted: boolean; reason: string };

export interface PushRegistrationDeps {
  platform?: string;
  requestPermission?: () => Promise<boolean>;
  getRegistrationId?: () => Promise<string | null>;
}

/**
 * One registration attempt. Notification permission and device reporting
 * are decoupled: the device is reported even when permission is denied,
 * so granting permission later makes pushes reachable immediately.
 * Failures carry a visible reason instead of being swallowed.
 */
export async function ensurePushRegistration(
  apiClient: ApiClient,
  deps: PushRegistrationDeps = {},
): Promise<PushRegistrationResult> {
  const platform = deps.platform ?? Platform.OS;
  if (platform !== 'android') {
    return { status: 'unavailable', permissionGranted: false, reason: 'unsupported-platform' };
  }
  const requestPermission = deps.requestPermission ?? requestNotificationPermission;
  const getRegistrationId = deps.getRegistrationId ?? getJPushRegistrationId;
  let permissionGranted = false;
  try {
    permissionGranted = await requestPermission().catch(() => false);
    const registrationId = await getRegistrationId();
    if (!registrationId) {
      return { status: 'unavailable', permissionGranted, reason: 'no-registration-id' };
    }
    await registerPushDevice(apiClient, registrationId);
    return { status: 'registered', registrationId, permissionGranted };
  } catch (error) {
    return {
      status: 'failed',
      permissionGranted,
      reason: error instanceof Error ? error.message : String(error),
    };
  }
}

/** On logout: detach this phone from the account before tokens are cleared. */
export async function removePushRegistration(
  apiClient: ApiClient,
  deps: Pick<PushRegistrationDeps, 'getRegistrationId'> = {},
): Promise<void> {
  const getRegistrationId = deps.getRegistrationId ?? getJPushRegistrationId;
  try {
    const registrationId = await getRegistrationId();
    if (registrationId) {
      await unregisterPushDevice(apiClient, registrationId);
    }
  } catch {
    // Best-effort: backend ownership transfer on next login is the backstop.
  }
}

export type PushStatus =
  | { kind: 'idle' }
  | { kind: 'registering' }
  | { kind: 'registered'; permissionGranted: boolean }
  | { kind: 'failed'; reason: string };

export function pushStatusLabel(status: PushStatus): string {
  switch (status.kind) {
    case 'registered':
      return status.permissionGranted ? '已注册' : '已注册 · 通知未授权';
    case 'registering':
      return '注册中…';
    case 'failed':
      return `注册失败（${status.reason}）`;
    case 'idle':
      return '未登录';
  }
}

export const PUSH_RETRY_DELAYS_MS = [5000, 15000, 60000] as const;

export interface PushRegistrationRetryDeps extends PushRegistrationDeps {
  schedule?: (fn: () => void, ms: number) => () => void;
  onStatus?: (status: PushStatus) => void;
  onRegistered?: (registrationId: string) => void;
}

export interface PushRegistrationRetryHandle {
  cancel: () => void;
  retryNow: () => void;
}

/**
 * Registration with backoff. The JPush registration_id is generated
 * asynchronously after init, so reading it once right after login often
 * yields empty; retry at 5s/15s/60s and on foreground (retryNow) until
 * the backend confirms. Only success settles the status as registered;
 * cancel() on logout/account switch drops pending retries and results.
 */
export function startPushRegistrationRetry(
  apiClient: ApiClient,
  deps: PushRegistrationRetryDeps = {},
): PushRegistrationRetryHandle {
  const schedule =
    deps.schedule ??
    ((fn: () => void, ms: number) => {
      const timer = setTimeout(fn, ms);
      return () => clearTimeout(timer);
    });
  let cancelled = false;
  let settled = false;
  let attempt = 0;
  let cancelTimer: (() => void) | null = null;

  const run = async () => {
    if (cancelled || settled) return;
    deps.onStatus?.({ kind: 'registering' });
    const result = await ensurePushRegistration(apiClient, deps);
    if (cancelled || settled) return;
    if (result.status === 'registered') {
      settled = true;
      deps.onRegistered?.(result.registrationId);
      deps.onStatus?.({ kind: 'registered', permissionGranted: result.permissionGranted });
      return;
    }
    deps.onStatus?.({ kind: 'failed', reason: result.reason });
    const delay = PUSH_RETRY_DELAYS_MS[Math.min(attempt, PUSH_RETRY_DELAYS_MS.length - 1)];
    attempt += 1;
    cancelTimer = schedule(() => {
      cancelTimer = null;
      void run();
    }, delay);
  };

  void run();

  return {
    cancel: () => {
      cancelled = true;
      cancelTimer?.();
      cancelTimer = null;
    },
    retryNow: () => {
      if (cancelled || settled) return;
      cancelTimer?.();
      cancelTimer = null;
      void run();
    },
  };
}
