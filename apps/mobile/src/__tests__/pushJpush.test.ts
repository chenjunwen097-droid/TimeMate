/**
 * JPush mobile layer: permission + registration_id 上报、点击跳转白名单、
 * 原生模块缺失时降级（Web/访客/未打原生包不报错）。
 */
import {
  parsePushRoute,
  registerPushDevice,
  unregisterPushDevice,
} from '@/api/push';
import {
  ensurePushRegistration,
  removePushRegistration,
} from '@/push/pushRegistration';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const withJPush = require('../../plugins/withJPush');

describe('push api', () => {
  it('registers device with backend', async () => {
    const request = jest.fn(async () => ({ id: 'd1' }));
    await registerPushDevice(request as never, 'reg-123');
    expect(request).toHaveBeenCalledWith('/api/v1/push/devices', {
      method: 'POST',
      body: JSON.stringify({ registration_id: 'reg-123', platform: 'android' }),
    });
  });

  it('unregisters device', async () => {
    const request = jest.fn(async () => undefined);
    await unregisterPushDevice(request as never, 'reg/123');
    expect(request).toHaveBeenCalledWith('/api/v1/push/devices/reg%2F123', {
      method: 'DELETE',
    });
  });
});

describe('push route whitelist', () => {
  it.each([
    [{ kind: 'chat', route: '/conversation' }, '/conversation'],
    [{ kind: 'capsule', route: '/emotion/capsule' }, '/emotion/capsule'],
    [{ kind: 'miss', route: '/doll/light' }, '/doll/light'],
    [{ kind: 'status', route: '/' }, '/'],
    [{ kind: 'doll_state', route: '/doll/light' }, '/doll/light'],
  ])('maps %o to %s', (extras, expected) => {
    expect(parsePushRoute(extras)).toBe(expected);
  });

  it('rejects unknown or external routes', () => {
    expect(parsePushRoute({ kind: 'chat', route: 'https://evil.example' })).toBeNull();
    expect(parsePushRoute({ kind: 'private_vent', route: '/private-vent' })).toBeNull();
    expect(parsePushRoute(null)).toBeNull();
    expect(parsePushRoute('nope')).toBeNull();
  });
});

describe('ensurePushRegistration', () => {
  it('requests permission, reads registration id, reports to backend', async () => {
    const request = jest.fn(async () => ({}));
    const result = await ensurePushRegistration(request as never, {
      platform: 'android',
      requestPermission: async () => true,
      getRegistrationId: async () => 'reg-abc',
    });
    expect(result).toEqual({ status: 'registered', registrationId: 'reg-abc' });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('skips when permission denied', async () => {
    const request = jest.fn(async () => ({}));
    const result = await ensurePushRegistration(request as never, {
      platform: 'android',
      requestPermission: async () => false,
      getRegistrationId: async () => 'reg-abc',
    });
    expect(result.status).toBe('permission-denied');
    expect(request).not.toHaveBeenCalled();
  });

  it('degrades when native module missing (web/guest/no native build)', async () => {
    const request = jest.fn(async () => ({}));
    const result = await ensurePushRegistration(request as never, {
      platform: 'web',
      requestPermission: async () => true,
      getRegistrationId: async () => null,
    });
    expect(result.status).toBe('unavailable');
    expect(request).not.toHaveBeenCalled();
  });

  it('never throws when backend report fails', async () => {
    const request = jest.fn(async () => {
      throw new Error('offline');
    });
    const result = await ensurePushRegistration(request as never, {
      platform: 'android',
      requestPermission: async () => true,
      getRegistrationId: async () => 'reg-abc',
    });
    expect(result.status).toBe('failed');
  });

  it('removePushRegistration unregisters best-effort', async () => {
    const request = jest.fn(async () => undefined);
    await removePushRegistration(request as never, {
      getRegistrationId: async () => 'reg-abc',
    });
    expect(request).toHaveBeenCalledWith('/api/v1/push/devices/reg-abc', {
      method: 'DELETE',
    });
  });
});

describe('withJPush config plugin transforms', () => {
  it('adds POST_NOTIFICATIONS permission and JPUSH meta-data', () => {
    const manifest = {
      manifest: {
        $: {},
        'uses-permission': [],
        application: [{ $: { 'android:name': '.MainApplication' } }],
      },
    };
    const result = withJPush.__test.applyManifest(manifest, {
      appKey: '4ec168590a8f626f303b4750',
      channel: 'developer-default',
    });
    const permissions = result.manifest['uses-permission'].map(
      (entry: { $: Record<string, string> }) => entry.$['android:name'],
    );
    expect(permissions).toContain('android.permission.POST_NOTIFICATIONS');
    const meta = result.manifest.application[0]['meta-data'];
    const byName = Object.fromEntries(
      meta.map((entry: { $: Record<string, string> }) => [
        entry.$['android:name'],
        entry.$['android:value'],
      ]),
    );
    expect(byName.JPUSH_APPKEY).toBe('4ec168590a8f626f303b4750');
    expect(byName.JPUSH_CHANNEL).toBe('developer-default');
  });

  it('is idempotent on manifest', () => {
    const manifest = {
      manifest: {
        $: {},
        'uses-permission': [
          { $: { 'android:name': 'android.permission.POST_NOTIFICATIONS' } },
        ],
        application: [
          {
            $: { 'android:name': '.MainApplication' },
            'meta-data': [
              { $: { 'android:name': 'JPUSH_APPKEY', 'android:value': 'old' } },
            ],
          },
        ],
      },
    };
    const once = withJPush.__test.applyManifest(manifest, { appKey: 'new-key' });
    const twice = withJPush.__test.applyManifest(once, { appKey: 'new-key' });
    expect(twice.manifest['uses-permission']).toHaveLength(1);
    const meta = twice.manifest.application[0]['meta-data'].filter(
      (entry: { $: Record<string, string> }) => entry.$['android:name'] === 'JPUSH_APPKEY',
    );
    expect(meta).toHaveLength(1);
    expect(meta[0].$['android:value']).toBe('new-key');
  });

  it('marks JPUSH meta-data tools:replace so AAR values do not conflict', () => {
    // Regression: JPush AAR manifest declares JPUSH_APPKEY/JPUSH_CHANNEL
    // with placeholder values; without tools:replace the manifest merger
    // fails the release build (hand-patched in the 2026-12-13 APK build).
    const manifest = {
      manifest: {
        $: {},
        'uses-permission': [],
        application: [{ $: { 'android:name': '.MainApplication' } }],
      },
    };
    const result = withJPush.__test.applyManifest(manifest, {
      appKey: '4ec168590a8f626f303b4750',
      channel: 'developer-default',
    });
    expect(result.manifest.$['xmlns:tools']).toBe(
      'http://schemas.android.com/tools',
    );
    const meta = result.manifest.application[0]['meta-data'];
    for (const entry of meta) {
      expect(entry.$['tools:replace']).toBe('android:value');
    }
  });

  it('injects JPUSH manifest placeholders into defaultConfig once', () => {
    // Regression: JPush AAR manifest references ${JPUSH_PKGNAME} etc.;
    // without manifestPlaceholders the manifest merger fails.
    const gradle = [
      'android {',
      '    defaultConfig {',
      "        applicationId 'com.timemate.app'",
      '        minSdkVersion rootProject.ext.minSdkVersion',
      '    }',
      '}',
      'dependencies {',
      "    implementation 'com.facebook.react:react-android'",
      '}',
      '',
    ].join('\n');
    const options = {
      appKey: '4ec168590a8f626f303b4750',
      channel: 'developer-default',
      packageName: 'com.timemate.app',
    };
    const once = withJPush.__test.applyAppGradle(gradle, options);
    const twice = withJPush.__test.applyAppGradle(once, options);
    expect(once).toContain(
      "manifestPlaceholders = [JPUSH_PKGNAME: 'com.timemate.app', " +
        "JPUSH_APPKEY: '4ec168590a8f626f303b4750', " +
        "JPUSH_CHANNEL: 'developer-default']",
    );
    expect(twice.match(/manifestPlaceholders/g)).toHaveLength(1);
    expect(twice.match(/cn\.jiguang\.sdk:jpush/g)).toHaveLength(1);
  });

  it('injects jpush gradle dependencies once', () => {
    const gradle = "dependencies {\n    implementation 'com.facebook.react:react-android'\n}\n";
    const once = withJPush.__test.applyAppGradle(gradle);
    const twice = withJPush.__test.applyAppGradle(once);
    expect(once).toContain('cn.jiguang.sdk:jpush');
    expect(once).toContain('cn.jiguang.sdk:jcore');
    expect(twice.match(/cn\.jiguang\.sdk:jpush/g)).toHaveLength(1);
  });
});
