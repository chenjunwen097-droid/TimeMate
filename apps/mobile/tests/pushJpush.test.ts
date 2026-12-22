/**
 * JPush （极光推送）移植：插件配置、注册上报、点击路由白名单。
 * 原生模块只在真机构建里存在，JS 层全部可降级。
 */
import { describe, expect, jest, test } from '@jest/globals';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import appConfig from '../app.json';
import { parsePushRoute } from '../src/push/pushClient';
import {
  ensurePushRegistration,
  pushStatusLabel,
  startPushRegistrationRetry,
} from '../src/push/pushRegistration';
import type { ApiClient } from '../src/transport/apiClient';

describe('withJPush plugin wiring', () => {
  test('app.json registers the plugin with the public AppKey', () => {
    const plugins = (appConfig.expo.plugins ?? []) as unknown[];
    const entry = plugins.find(
      (p) => Array.isArray(p) && p[0] === './plugins/withJPush',
    ) as [string, { appKey?: string }] | undefined;
    expect(entry).toBeDefined();
    expect(entry?.[1].appKey).toBe('4ec168590a8f626f303b4750');
    expect(existsSync(join(__dirname, '..', 'plugins', 'withJPush.js'))).toBe(true);
  });

  test('package stays com.timemate.app (matches the JPush console app)', () => {
    expect(appConfig.expo.android.package).toBe('com.timemate.app');
  });
});

describe('parsePushRoute whitelist', () => {
  test('known kinds map to in-app routes', () => {
    expect(parsePushRoute({ kind: 'chat', route: '/messages' })).toBe('/messages');
    expect(parsePushRoute({ kind: 'capsule' })).toBe('/emotion/capsule');
    expect(parsePushRoute({ kind: 'miss' })).toBe('/doll/light');
    expect(parsePushRoute({ kind: 'status' })).toBe('/');
    expect(parsePushRoute({ kind: 'review' })).toBe('/review');
    expect(parsePushRoute({ kind: 'archive' })).toBe('/relationship-profile');
    expect(parsePushRoute({ kind: 'light' })).toBe('/doll/light');
  });

  test('unknown kind or mismatched route is rejected', () => {
    expect(parsePushRoute({ kind: 'chat', route: 'https://evil.example' })).toBeNull();
    expect(parsePushRoute({ kind: 'private-vent' })).toBeNull();
    expect(parsePushRoute(null)).toBeNull();
    expect(parsePushRoute('chat')).toBeNull();
  });
});

describe('ensurePushRegistration', () => {
  const fakeClient = () => {
    const request = jest.fn(async (_options: unknown) => ({}));
    return { client: { request } as unknown as ApiClient, request };
  };

  test('registers the native registration_id after permission', async () => {
    const { client, request } = fakeClient();
    const result = await ensurePushRegistration(client, {
      platform: 'android',
      requestPermission: async () => true,
      getRegistrationId: async () => 'rid-1',
    });
    expect(result).toEqual({
      status: 'registered',
      registrationId: 'rid-1',
      permissionGranted: true,
    });
    expect(request).toHaveBeenCalledWith({
      method: 'POST',
      path: '/api/v1/push/devices',
      body: { registration_id: 'rid-1', platform: 'android' },
    });
  });

  test('permission denied still reports the device (decoupled)', async () => {
    const { client, request } = fakeClient();
    await expect(
      ensurePushRegistration(client, {
        platform: 'android',
        requestPermission: async () => false,
        getRegistrationId: async () => 'rid-1',
      }),
    ).resolves.toEqual({
      status: 'registered',
      registrationId: 'rid-1',
      permissionGranted: false,
    });
    expect(request).toHaveBeenCalledTimes(1);
  });

  test('empty registration_id is unavailable with a visible reason', async () => {
    const { client, request } = fakeClient();
    await expect(
      ensurePushRegistration(client, {
        platform: 'android',
        requestPermission: async () => true,
        getRegistrationId: async () => null,
      }),
    ).resolves.toEqual({
      status: 'unavailable',
      permissionGranted: true,
      reason: 'no-registration-id',
    });
    await expect(
      ensurePushRegistration(client, { platform: 'web' }),
    ).resolves.toEqual({
      status: 'unavailable',
      permissionGranted: false,
      reason: 'unsupported-platform',
    });
    expect(request).not.toHaveBeenCalled();
  });

  test('report failure carries the error message instead of swallowing it', async () => {
    const request = jest.fn(async (_options: unknown) => {
      throw new Error('HTTP 500');
    });
    const result = await ensurePushRegistration(
      { request } as unknown as ApiClient,
      {
        platform: 'android',
        requestPermission: async () => true,
        getRegistrationId: async () => 'rid-1',
      },
    );
    expect(result).toEqual({
      status: 'failed',
      permissionGranted: true,
      reason: 'HTTP 500',
    });
  });
});


describe('startPushRegistrationRetry', () => {
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
  const fakeClient = () => {
    const request = jest.fn(async (_options: unknown) => ({}));
    return { client: { request } as unknown as ApiClient, request };
  };

  test('empty id retries with backoff until it succeeds', async () => {
    const { client, request } = fakeClient();
    const ids: Array<string | null> = [null, null, 'rid-9'];
    const delays: number[] = [];
    const scheduled: Array<() => void> = [];
    const statuses: string[] = [];
    const handle = startPushRegistrationRetry(client, {
      platform: 'android',
      requestPermission: async () => true,
      getRegistrationId: async () => ids.shift() ?? null,
      schedule: (fn, ms) => {
        delays.push(ms);
        scheduled.push(fn);
        return () => {};
      },
      onStatus: (status) => statuses.push(status.kind),
    });
    await flush();
    expect(delays).toEqual([5000]);
    scheduled.shift()?.();
    await flush();
    expect(delays).toEqual([5000, 15000]);
    scheduled.shift()?.();
    await flush();
    expect(request).toHaveBeenCalledTimes(1);
    expect(statuses).toContain('registered');
    handle.cancel();
  });

  test('cancel stops pending retries (logout / account switch)', async () => {
    const { client, request } = fakeClient();
    const scheduled: Array<() => void> = [];
    const handle = startPushRegistrationRetry(client, {
      platform: 'android',
      requestPermission: async () => true,
      getRegistrationId: async () => null,
      schedule: (fn) => {
        scheduled.push(fn);
        return () => {};
      },
    });
    await flush();
    handle.cancel();
    scheduled.shift()?.();
    await flush();
    expect(request).not.toHaveBeenCalled();
  });

  test('retryNow re-attempts immediately (foreground)', async () => {
    const { client, request } = fakeClient();
    const ids: Array<string | null> = [null, 'rid-2'];
    const handle = startPushRegistrationRetry(client, {
      platform: 'android',
      requestPermission: async () => true,
      getRegistrationId: async () => ids.shift() ?? null,
      schedule: () => () => {},
    });
    await flush();
    handle.retryNow();
    await flush();
    expect(request).toHaveBeenCalledTimes(1);
    handle.cancel();
  });
});

describe('pushStatusLabel', () => {
  test('maps every status to honest copy', () => {
    expect(pushStatusLabel({ kind: 'registered', permissionGranted: true })).toBe('已注册');
    expect(pushStatusLabel({ kind: 'registered', permissionGranted: false })).toBe(
      '已注册 · 通知未授权',
    );
    expect(pushStatusLabel({ kind: 'registering' })).toBe('注册中…');
    expect(pushStatusLabel({ kind: 'failed', reason: 'no-registration-id' })).toContain(
      '注册失败',
    );
    expect(pushStatusLabel({ kind: 'idle' })).toBe('未登录');
  });
});
