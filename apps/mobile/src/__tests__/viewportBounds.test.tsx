import { render } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ExploreScreen from '@/app/(tabs)/explore';
import ProfileScreen from '@/app/(tabs)/profile';
import AssetsScreen from '@/app/emotion/assets';
import CapsuleScreen from '@/app/emotion/capsule';
import CapsuleResultScreen from '@/app/emotion/capsule-result';
import EmotionCardScreen from '@/app/emotion/card';
import CardPreviewScreen from '@/app/emotion/card-preview';
import DiaryScreen from '@/app/emotion/diary';
import TagsScreen from '@/app/emotion/tags';
import CommonMemoriesScreen from '@/app/memories';
import ProfileEditScreen from '@/app/profile/edit';
import SandboxScreen from '@/app/relationship/sandbox';
import StoryGameScreen from '@/app/relationship/story-game';
import { AuthForm } from '@/components/AuthForm';
import { PrivateVentScreen } from '@/privateVent/PrivateVentScreen';
import { PrivateVentVoiceScreen } from '@/privateVent/VoiceScreen';
import { PrototypeProvider } from '@/prototype/PrototypeContext';

jest.mock('expo-audio', () => ({
  RecordingPresets: { HIGH_QUALITY: {} },
  useAudioRecorder: () => ({
    prepareToRecordAsync: jest.fn(async () => undefined),
    record: jest.fn(),
    stop: jest.fn(async () => undefined),
    uri: 'file:///cache/capsule.m4a',
    currentTime: 2.0,
    getStatus: jest.fn(() => ({ durationMillis: 2000, fileSize: 2048 })),
    isRecording: false,
  }),
  AudioModule: {
    requestRecordingPermissionsAsync: jest.fn(async () => ({ granted: true })),
  },
  setAudioModeAsync: jest.fn(async () => undefined),
}));

jest.mock('expo-router', () => ({
  router: {
    back: jest.fn(),
    push: jest.fn(),
    replace: jest.fn(),
    dismissAll: jest.fn(),
  },
}));

jest.mock('@/auth/AuthContext', () => {
  const auth = {
    user: {
      id: 'user-1',
      email: 'me@example.com',
      nickname: '小满',
      avatar_key: 'peach',
      gender: 'female',
      created_at: '2026-11-16T00:00:00Z',
    },
    request: jest.fn(),
    login: jest.fn(),
    register: jest.fn(),
    logout: jest.fn(),
    updateProfile: jest.fn(),
  };
  return {
    useAuth: () => auth,
    useOptionalAuth: () => auth,
  };
});

jest.mock('@/couples/CoupleContext', () => ({
  useCouple: () => ({
    couple: {
      id: 'couple-1',
      partner: {
        id: 'partner-1',
        email: 'partner@example.com',
        nickname: '阿屿',
        avatar_key: 'sky',
        gender: 'male',
      },
      created_at: '2026-11-16T00:00:00Z',
    },
  }),
}));

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

async function renderInsidePhoneWindow(ui: ReactElement) {
  return await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <PrototypeProvider>{ui}</PrototypeProvider>
    </SafeAreaProvider>,
  );
}

function verticalScrollViewCount(node: unknown): number {
  if (!node || typeof node !== 'object') return 0;
  if (Array.isArray(node)) {
    return node.reduce((sum, item) => sum + verticalScrollViewCount(item), 0);
  }
  const el = node as { type?: string; props?: Record<string, unknown>; children?: unknown[] };
  const self = el.type === 'RCTScrollView' && !el.props?.horizontal ? 1 : 0;
  return self + verticalScrollViewCount(el.children);
}

describe('Viewport bounds across non-chat and non-memories screens', () => {
  it.each<[string, () => ReactElement]>([
    ['EmotionCardScreen', () => <EmotionCardScreen />],
    ['CardPreviewScreen', () => <CardPreviewScreen />],
    ['CapsuleResultScreen', () => <CapsuleResultScreen />],
    ['TagsScreen', () => <TagsScreen />],
    ['AssetsScreen', () => <AssetsScreen />],
    ['ProfileEditScreen', () => <ProfileEditScreen />],
    ['SandboxScreen', () => <SandboxScreen />],
    ['StoryGameScreen', () => <StoryGameScreen />],
    ['ExploreScreen', () => <ExploreScreen />],
    ['ProfileScreen', () => <ProfileScreen />],
    ['AuthForm login', () => <AuthForm mode="login" />],
    ['AuthForm register', () => <AuthForm mode="register" />],
    [
      'PrivateVentScreen',
      () => (
        <PrivateVentScreen
          transport={{
            createReflection: jest.fn(),
          }}
        />
      ),
    ],
    [
      'PrivateVentVoiceScreen',
      () => (
        <PrivateVentVoiceScreen
          recorder={{
            requestPermission: jest.fn(async () => true),
            start: jest.fn(async () => undefined),
            stop: jest.fn(),
            cancel: jest.fn(async () => undefined),
            discard: jest.fn(async () => undefined),
          }}
          transport={{
            transcribe: jest.fn(),
          }}
        />
      ),
    ],
  ])('%s fits inside the phone window without vertical ScrollView', async (_name, build) => {
    const screen = await renderInsidePhoneWindow(build());
    expect(verticalScrollViewCount(screen.toJSON())).toBe(0);
  });

  it('状态卡片页标题下无副标题小字（票09）', async () => {
    const screen = await renderInsidePhoneWindow(<EmotionCardScreen />);
    expect(screen.getByText('状态卡片')).toBeTruthy();
    expect(screen.queryByText('所见即所得 · 贴在桌角的 48 小时拍立得')).toBeNull();
  });

  it('keeps CommonMemoriesScreen and DiaryScreen vertically scrollable', async () => {
    const memories = await renderInsidePhoneWindow(<CommonMemoriesScreen />);
    expect(verticalScrollViewCount(memories.toJSON())).toBeGreaterThanOrEqual(1);

    const diary = await renderInsidePhoneWindow(<DiaryScreen />);
    expect(verticalScrollViewCount(diary.toJSON())).toBeGreaterThanOrEqual(1);
  });

  it('keeps CapsuleScreen vertically scrollable (drift-bottle sea, timemate_ui.md §七)', async () => {
    // 三层海景（海面 / 浅滩 / 海底归档）超出单屏，纵向滚动是设计行为，不再套用无滚动约束。
    const capsule = await renderInsidePhoneWindow(<CapsuleScreen />);
    expect(verticalScrollViewCount(capsule.toJSON())).toBeGreaterThanOrEqual(1);
  });
});
