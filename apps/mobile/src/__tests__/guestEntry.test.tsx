/**
 * 访客直达首页改造：入口守卫、我的访客态、三档拦截提示、私密倾诉残留清理。
 */
import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';

import { fireEvent, render } from '@testing-library/react-native';
import * as ImagePicker from 'expo-image-picker';
import { Redirect, router } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import HomeScreen from '@/app/(tabs)/index';
import MessagesScreen from '@/app/(tabs)/messages';
import ProfileScreen from '@/app/(tabs)/profile';
import CapsuleScreen from '@/app/emotion/capsule';
import EmotionCardScreen from '@/app/emotion/card';
import CardPreviewScreen from '@/app/emotion/card-preview';
import MaMaiChatScreen from '@/app/mamai/index';
import MaMaiSettingsScreen from '@/app/profile/mamai-settings';
import { PrototypeProvider } from '@/prototype/PrototypeContext';
import { resolvePostLoginRedirect } from '@/utils/postLoginRedirect';
import { resolveRootGuards } from '@/utils/rootGuards';

let mockAuthValue: Record<string, unknown> = {};

jest.mock('@/auth/AuthContext', () => ({
  useAuth: () => mockAuthValue,
  useOptionalAuth: () => mockAuthValue,
}));

jest.mock('@/couples/CoupleContext', () => ({
  useCouple: () => ({ couple: null, unlinkCouple: jest.fn(async () => undefined) }),
}));

const mockAudioRecorder = {
  prepareToRecordAsync: jest.fn(async () => undefined),
  record: jest.fn(),
  stop: jest.fn(async () => undefined),
  uri: null,
  getStatus: () => ({ metering: -45, durationMillis: 0 }),
};

jest.mock('expo-router', () => {
  const ReactLocal = jest.requireActual('react');
  return {
    router: { back: jest.fn(), push: jest.fn(), replace: jest.fn() },
    useFocusEffect: (effect: () => void) => {
      ReactLocal.useEffect(effect, []);
    },
    useLocalSearchParams: () => ({}),
    Redirect: jest.fn(() => null),
  };
});

jest.mock('expo-audio', () => ({
  RecordingPresets: { HIGH_QUALITY: {} },
  useAudioRecorder: () => mockAudioRecorder,
  AudioModule: {
    requestRecordingPermissionsAsync: jest.fn(async () => ({ granted: true })),
  },
  setAudioModeAsync: jest.fn(async () => undefined),
}));

jest.mock('expo-image-picker', () => ({
  MediaTypeOptions: { Images: 'Images' },
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchImageLibraryAsync: jest.fn(async () => ({ canceled: true, assets: [] })),
}));

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

function guestAuth() {
  mockAuthValue = {
    status: 'anonymous',
    user: null,
    accessToken: null,
    guestMode: true,
    request: jest.fn(async () => {
      throw new Error('Authentication is required');
    }),
    logout: jest.fn(async () => undefined),
    enterGuestMode: jest.fn(),
  };
}

function unpairedAuth() {
  mockAuthValue = {
    status: 'authenticated',
    user: { id: 'user-1', email: 'me@example.com', nickname: '小满', avatar_key: 'peach' },
    accessToken: 'token',
    guestMode: false,
    request: jest.fn(async () => ({})),
    logout: jest.fn(async () => undefined),
    enterGuestMode: jest.fn(),
  };
}

async function renderWithPrototype(element: React.ReactElement) {
  return render(
    <SafeAreaProvider initialMetrics={metrics}>
      <PrototypeProvider useFixtureStatusCards={false}>{element}</PrototypeProvider>
    </SafeAreaProvider>,
  );
}

describe('root guards', () => {
  it('lets an unauthenticated guest enter the app and reach the login page', () => {
    const guards = resolveRootGuards({
      authStatus: 'anonymous',
      guestMode: true,
      coupleStatus: 'unpaired',
    });
    expect(guards.canEnterApp).toBe(true);
    expect(guards.canAccessAuth).toBe(true);
    expect(guards.needsPairing).toBe(false);
  });

  it('lets a logged-in unpaired user enter the app without forced pairing, and keeps them off the login page', () => {
    const guards = resolveRootGuards({
      authStatus: 'authenticated',
      guestMode: false,
      coupleStatus: 'unpaired',
    });
    expect(guards.canEnterApp).toBe(true);
    expect(guards.canAccessAuth).toBe(false);
    expect(guards.authRedirect).toBe('/profile');
    // 配对页仍可从「我的」进入（needsPairing 只控制配对路由本身可达）。
    expect(guards.needsPairing).toBe(true);
  });

  it('lets a paired user enter the app and keeps them off the pairing page', () => {
    const guards = resolveRootGuards({
      authStatus: 'authenticated',
      guestMode: false,
      coupleStatus: 'paired',
    });
    expect(guards.canEnterApp).toBe(true);
    expect(guards.needsPairing).toBe(false);
  });
});

describe('profile guest state', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    guestAuth();
  });

  it('shows the guest data note and routes every login entry to /login', async () => {
    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <ProfileScreen />
      </SafeAreaProvider>,
    );

    expect(screen.getByText(/访客本地体验的数据不会保存/)).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('编辑个人资料'));
    expect(router.push).toHaveBeenCalledWith('/login');

    await fireEvent.press(screen.getByLabelText('去登录配对'));
    expect(router.push).toHaveBeenCalledWith('/login');

    await fireEvent.press(screen.getByLabelText('账号与安全'));
    expect(router.push).toHaveBeenCalledWith('/login');

    await fireEvent.press(screen.getByLabelText('麦麦守护与偏好'));
    expect(router.push).toHaveBeenCalledWith('/login');
    expect(router.push).not.toHaveBeenCalledWith('/profile/mamai-settings');

    await fireEvent.press(screen.getByLabelText('登录 / 注册'));
    expect(router.push).toHaveBeenCalledWith('/login');
    expect(screen.queryByText('返回登录页')).toBeNull();
  });
});

describe('tier interception prompts', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('blocks capsule recording for guests before the drawer opens', async () => {
    guestAuth();
    const screen = await renderWithPrototype(<CapsuleScreen />);
    await fireEvent.press(screen.getByText('寄一枚情感胶囊'));
    expect(screen.getByText(/登录并配对后才能寄出情感胶囊/)).toBeTruthy();
    expect(screen.queryByTestId('capsule-modal')).toBeNull();
  });

  it('blocks capsule recording for unpaired users with a pairing prompt', async () => {
    unpairedAuth();
    const screen = await renderWithPrototype(<CapsuleScreen />);
    await fireEvent.press(screen.getByText('寄一枚情感胶囊'));
    expect(screen.getByText(/配对后才能寄出情感胶囊/)).toBeTruthy();
    expect(screen.queryByTestId('capsule-modal')).toBeNull();
  });

  it('blocks status photo picking for guests before the picker opens', async () => {
    guestAuth();
    const screen = await renderWithPrototype(<EmotionCardScreen />);
    await fireEvent.press(screen.getByLabelText('加一张照片'));
    expect(screen.getByText(/登录并配对后才能同步状态照片/)).toBeTruthy();
    expect(ImagePicker.launchImageLibraryAsync).not.toHaveBeenCalled();
  });

  it('labels the status preview as a local preview for unpaired users', async () => {
    unpairedAuth();
    const screen = await renderWithPrototype(<CardPreviewScreen />);
    expect(screen.getByText(/本地预览，不会同步给 TA/)).toBeTruthy();
    expect(screen.getByText('保存到本地预览')).toBeTruthy();
    expect(screen.queryByText('发布新状态')).toBeNull();
  });

  it('redirects guests deep-linking to MaMai to login with next=/mamai', async () => {
    guestAuth();
    const screen = await renderWithPrototype(<MaMaiChatScreen />);
    expect(Redirect).toHaveBeenCalledWith(
      expect.objectContaining({ href: '/login?next=/mamai' }),
      undefined,
    );
  });

  it('sends guests tapping MaMai on home and messages straight to login', async () => {
    guestAuth();
    const home = await renderWithPrototype(<HomeScreen />);
    await fireEvent.press(home.getByLabelText('打开麦麦聊天'));
    expect(router.push).toHaveBeenCalledWith('/login?next=/mamai');

    jest.clearAllMocks();
    const messages = await renderWithPrototype(<MessagesScreen />);
    await fireEvent.press(messages.getByText('麦麦'));
    expect(router.push).toHaveBeenCalledWith('/login?next=/mamai');
  });

  it('never shows demo MaMai conversation while real history is not loaded', async () => {
    unpairedAuth();
    mockAuthValue = { ...mockAuthValue, accessToken: null };
    const screen = await renderWithPrototype(<MaMaiChatScreen />);
    expect(screen.getByText(/正在打开和麦麦的对话/)).toBeTruthy();
    expect(screen.queryByText(/TA 今天回消息有点慢/)).toBeNull();
    expect(screen.queryByText(/晚上好。今天想先聊聊/)).toBeNull();
  });

  it('shows a login guide on the MaMai settings route for guests', async () => {
    guestAuth();
    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <MaMaiSettingsScreen />
      </SafeAreaProvider>,
    );
    expect(screen.getByText(/登录后才能设置麦麦守护与偏好/)).toBeTruthy();
    await fireEvent.press(screen.getByText('去登录'));
    expect(router.push).toHaveBeenCalledWith('/login');
  });
});

describe('post-login redirect whitelist', () => {
  it('only allows known in-app paths', () => {
    expect(resolvePostLoginRedirect('/mamai')).toBe('/mamai');
    expect(resolvePostLoginRedirect('/profile')).toBe('/profile');
    expect(resolvePostLoginRedirect('https://evil.example')).toBe('/profile');
    expect(resolvePostLoginRedirect('//evil.example')).toBe('/profile');
    expect(resolvePostLoginRedirect('/pairing')).toBe('/profile');
    expect(resolvePostLoginRedirect(undefined)).toBe('/profile');
  });
});

describe('GlassCard level guard', () => {
  it('has no GlassCard call without level outside tests', () => {
    const src = join(__dirname, '..');
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== '__tests__') walk(full);
        } else if (entry.name.endsWith('.tsx')) {
          const text = readFileSync(full, 'utf8');
          for (const match of text.matchAll(/<GlassCard\b[^>]*>/g)) {
            if (!match[0].includes('level=')) {
              offenders.push(`${full}: ${match[0]}`);
            }
          }
        }
      }
    };
    walk(src);
    expect(offenders).toEqual([]);
  });
});

describe('private vent residual cleanup', () => {
  it('has no private-vent route or API client left', () => {
    const src = join(__dirname, '..');
    expect(existsSync(join(src, 'app', 'private-vent'))).toBe(false);
    expect(existsSync(join(src, 'api', 'privateVent.ts'))).toBe(false);
    expect(existsSync(join(src, 'privateVent', 'PrivateVentScreen.tsx'))).toBe(false);
    expect(existsSync(join(src, 'privateVent', 'VoiceScreen.tsx'))).toBe(false);
  });
});
