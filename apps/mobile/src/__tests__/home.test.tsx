import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ExploreScreen from '@/app/(tabs)/explore';
import HomeScreen, { quickEntries } from '@/app/(tabs)/index';
import { PrototypeProvider } from '@/prototype/PrototypeContext';
import { colors } from '@/theme';

function countVerticalScrollViews(node: unknown): number {
  if (!node || typeof node !== 'object') return 0;
  if (Array.isArray(node)) {
    return node.reduce((sum, item) => sum + countVerticalScrollViews(item), 0);
  }
  const el = node as { type?: string; props?: Record<string, unknown>; children?: unknown[] };
  const self = el.type === 'RCTScrollView' && !el.props?.horizontal ? 1 : 0;
  return self + countVerticalScrollViews(el.children);
}

jest.mock('expo-router', () => ({
  router: {
    back: jest.fn(),
    push: jest.fn(),
    replace: jest.fn(),
  },
}));

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

async function renderHome() {
  return await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <PrototypeProvider>
        <HomeScreen />
      </PrototypeProvider>
    </SafeAreaProvider>,
  );
}

describe('Home', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('keeps developer-only backend health out of the user interface', async () => {
    const screen = await renderHome();

    expect(screen.queryByText('API 正常')).toBeNull();
    expect(screen.queryByText('服务不可用')).toBeNull();
    expect(screen.queryByText('连接中')).toBeNull();
    expect(screen.getByText('现在就做')).toBeTruthy();
    expect(screen.getByLabelText('TimeMate 品牌图标')).toBeTruthy();
    const heroDolls = screen.getByLabelText('TimeMate 双玩偶与金色爱心');
    expect(heroDolls.props.resizeMode).toBe('contain');
  });

  it('shows a shared status photo directly on Home', async () => {
    const partnerCard = {
      id: 'status-photo',
      owner_id: 'partner',
      owner_name: '林屿',
      owner_avatar_key: 'sky' as const,
      emotion: 'missing' as const,
      note: '今天的晚霞想给你看。',
      has_photo: true,
      photo_url: 'http://media.test/status.jpg',
      published_at: '2026-11-17T10:00:00Z',
      expires_at: '2099-11-19T10:00:00Z',
    };
    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <PrototypeProvider
          statusSync={{
            load: async () => ({
              mine: null,
              partner: partnerCard,
              memories: [partnerCard],
            }),
            publish: async () => partnerCard,
            removeMemory: async () => undefined,
          }}
          memorySync={{
            load: async () => ({ items: [] }),
            setFavorite: async () => ({
              id: 'status:status-photo',
              source_id: 'status-photo',
              kind: 'status',
              title: '林屿的状态',
              body: '今天的晚霞想给你看。',
              owner_id: 'partner',
              owner_name: '林屿',
              owner_avatar_key: 'sky',
              created_at: '2026-11-17T10:00:00Z',
              favorite: false,
              has_photo: true,
              media: null,
            }),
            remove: async () => undefined,
          }}
          useFixtureStatusCards={false}
        >
          <HomeScreen />
        </PrototypeProvider>
      </SafeAreaProvider>,
    );

    await waitFor(() =>
      expect(screen.getByLabelText('林屿的状态照片')).toBeTruthy(),
    );
    expect(countVerticalScrollViews(screen.toJSON())).toBe(0);
    const singlePhotoStyle = StyleSheet.flatten(
      screen.getByLabelText('林屿的状态照片').props.style,
    );
    expect(singlePhotoStyle.width).toBeGreaterThanOrEqual(76);
    expect(singlePhotoStyle.width).toBeLessThanOrEqual(104);
    expect(singlePhotoStyle.height).toBeGreaterThanOrEqual(76);
    expect(singlePhotoStyle.height).toBeLessThanOrEqual(100);
  });

  it('enlarges status card photos when both partners have active cards', async () => {
    const partnerCard = {
      id: 'status-partner-photo',
      owner_id: 'partner',
      owner_name: '林屿',
      owner_avatar_key: 'sky' as const,
      emotion: 'missing' as const,
      note: '海边晚霞。',
      has_photo: true,
      photo_url: 'http://media.test/sunset.jpg',
      published_at: '2026-11-17T10:00:00Z',
      expires_at: '2099-11-19T10:00:00Z',
    };
    const myCard = {
      id: 'status-mine-photo',
      owner_id: 'me',
      owner_name: '晚晚',
      owner_avatar_key: 'lavender' as const,
      emotion: 'calm' as const,
      note: '散步回家。',
      has_photo: true,
      photo_url: 'http://media.test/walk.jpg',
      published_at: '2026-11-17T11:00:00Z',
      expires_at: '2099-11-19T11:00:00Z',
    };
    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <PrototypeProvider
          statusSync={{
            load: async () => ({
              mine: myCard,
              partner: partnerCard,
              memories: [myCard, partnerCard],
            }),
            publish: async () => myCard,
            removeMemory: async () => undefined,
          }}
          memorySync={{
            load: async () => ({ items: [] }),
            setFavorite: jest.fn(),
            remove: jest.fn(),
          }}
          useFixtureStatusCards={false}
        >
          <HomeScreen />
        </PrototypeProvider>
      </SafeAreaProvider>,
    );

    const partnerPhoto = await screen.findByLabelText('林屿的状态照片');
    const minePhoto = screen.getByLabelText('晚晚的状态照片');
    expect(countVerticalScrollViews(screen.toJSON())).toBe(0);
    const partnerStyle = StyleSheet.flatten(partnerPhoto.props.style);
    const mineStyle = StyleSheet.flatten(minePhoto.props.style);
    expect(partnerStyle.width).toBeGreaterThanOrEqual(52);
    expect(partnerStyle.width).toBeLessThanOrEqual(72);
    expect(partnerStyle.height).toBeGreaterThanOrEqual(52);
    expect(partnerStyle.height).toBeLessThanOrEqual(72);
    expect(mineStyle.width).toBeGreaterThanOrEqual(52);
    expect(mineStyle.width).toBeLessThanOrEqual(72);
    expect(mineStyle.height).toBeGreaterThanOrEqual(52);
    expect(mineStyle.height).toBeLessThanOrEqual(72);
  });

  it('opens a Status Card showcase modal when tapping a card under 你们的状态', async () => {
    const partnerCard = {
      id: 'status-partner',
      owner_id: 'partner',
      owner_name: '林屿',
      owner_avatar_key: 'sky' as const,
      emotion: 'missing' as const,
      note: '今天路过海边，看到很像你喜欢的晚霞。',
      has_photo: true,
      photo_url: 'http://media.test/sunset.jpg',
      published_at: '2026-11-17T10:00:00Z',
      expires_at: '2099-11-19T10:00:00Z',
    };
    const myCard = {
      id: 'status-mine',
      owner_id: 'me',
      owner_name: '晚晚',
      owner_avatar_key: 'lavender' as const,
      emotion: 'calm' as const,
      note: '晚上想早点和你视频聊聊天。',
      has_photo: false,
      photo_url: null,
      published_at: '2026-11-17T11:00:00Z',
      expires_at: '2099-11-19T11:00:00Z',
    };
    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <PrototypeProvider
          statusSync={{
            load: async () => ({
              mine: myCard,
              partner: partnerCard,
              memories: [myCard, partnerCard],
            }),
            publish: async () => myCard,
            removeMemory: async () => undefined,
          }}
          memorySync={{
            load: async () => ({ items: [] }),
            setFavorite: jest.fn(),
            remove: jest.fn(),
          }}
          useFixtureStatusCards={false}
        >
          <HomeScreen />
        </PrototypeProvider>
      </SafeAreaProvider>,
    );

    const partnerCardButton = await screen.findByLabelText('查看林屿的状态卡片');
    await fireEvent.press(partnerCardButton);

    expect(router.push).not.toHaveBeenCalled();
    expect(screen.getByLabelText('状态卡片详情弹窗')).toBeTruthy();
    expect(screen.getByText('来自林屿')).toBeTruthy();
    expect(screen.queryByText('更换状态')).toBeNull();
    expect(screen.queryByText('取消状态')).toBeNull();

    await fireEvent.press(screen.getByLabelText('关闭状态卡片'));
    expect(screen.queryByLabelText('状态卡片详情弹窗')).toBeNull();

    await fireEvent.press(screen.getByLabelText('查看晚晚的状态卡片'));
    expect(router.push).not.toHaveBeenCalled();
    expect(screen.getByLabelText('状态卡片详情弹窗')).toBeTruthy();
    expect(screen.getByText('来自晚晚')).toBeTruthy();
    expect(screen.getByText('取消状态')).toBeTruthy();
    expect(screen.getByText('更换状态')).toBeTruthy();
    expect(screen.queryByLabelText('关闭状态卡片')).toBeNull();

    const cancelButtonStyle = StyleSheet.flatten(
      screen.getByLabelText('取消状态').props.style,
    );
    const replaceButtonStyle = StyleSheet.flatten(
      screen.getByLabelText('更换状态').props.style,
    );
    expect(cancelButtonStyle.flex).toBe(1);
    expect(replaceButtonStyle.flex).toBe(1);
    expect(cancelButtonStyle.height).toBe(48);
    expect(replaceButtonStyle.height).toBe(48);
    expect(StyleSheet.flatten(screen.getByText('取消状态').props.style).color).toBe(
      colors.danger,
    );
  });

  it('requires confirmation before cancelling own active status and keeps common memories', async () => {
    let activeMine: Record<string, unknown> | null = {
      id: 'status-mine',
      owner_id: 'me',
      owner_name: '晚晚',
      owner_avatar_key: 'lavender' as const,
      emotion: 'calm' as const,
      note: '晚上想早点和你视频聊聊天。',
      has_photo: false,
      photo_url: null,
      published_at: '2026-11-17T11:00:00Z',
      expires_at: '2099-11-19T11:00:00Z',
    };
    const cancelActive = jest.fn(async () => {
      activeMine = null;
    });
    const removeMemory = jest.fn();
    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <PrototypeProvider
          statusSync={{
            load: async () => ({
              mine: activeMine as never,
              partner: null,
              memories: [],
            }),
            publish: async () => activeMine as never,
            removeMemory: jest.fn(),
            cancelActive,
          }}
          memorySync={{
            load: async () => ({ items: [] }),
            setFavorite: jest.fn(),
            remove: removeMemory,
          }}
          useFixtureStatusCards={false}
        >
          <HomeScreen />
        </PrototypeProvider>
      </SafeAreaProvider>,
    );

    await fireEvent.press(await screen.findByLabelText('查看晚晚的状态卡片'));
    await fireEvent.press(screen.getByLabelText('取消状态'));

    expect(cancelActive).not.toHaveBeenCalled();
    expect(screen.getByText('确认取消当前状态？')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('取消'));
    expect(cancelActive).not.toHaveBeenCalled();
    expect(screen.getByLabelText('查看晚晚的状态卡片')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('取消状态'));
    await fireEvent.press(screen.getByLabelText('确认取消'));

    await waitFor(() => expect(cancelActive).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.queryByLabelText('查看晚晚的状态卡片')).toBeNull(),
    );
    expect(removeMemory).not.toHaveBeenCalled();
  });

  it('displays the full uncropped status photo with resizeMode="contain" inside the showcase modal', async () => {
    const photoStatus = {
      id: 'status-photo',
      owner_id: 'me',
      owner_name: '晚晚',
      owner_avatar_key: 'lavender' as const,
      emotion: 'calm' as const,
      note: '今天傍晚的天色很温柔。',
      has_photo: true,
      photo_url: 'http://media.test/download/home-status.jpg',
      published_at: '2026-11-17T11:00:00Z',
      expires_at: '2099-11-19T11:00:00Z',
    };
    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <PrototypeProvider
          statusSync={{
            load: async () => ({
              mine: photoStatus as never,
              partner: null,
              memories: [],
            }),
            publish: async () => photoStatus as never,
            removeMemory: jest.fn(),
            cancelActive: jest.fn(),
          }}
          useFixtureStatusCards={false}
        >
          <HomeScreen />
        </PrototypeProvider>
      </SafeAreaProvider>,
    );

    await fireEvent.press(await screen.findByLabelText('查看晚晚的状态卡片'));
    const fullImage = await screen.findByLabelText('状态卡片大图');
    expect(fullImage.props.resizeMode).toBe('cover');
    expect(fullImage.props.source).toEqual({
      uri: 'http://media.test/download/home-status.jpg',
    });
  });

  it('replaces Relationship Sandbox with Immersive Room in Home quick entries without duplicate top-right pill', async () => {
    const screen = await renderHome();

    expect(screen.queryByText('关系沙盘')).toBeNull();
    expect(screen.queryByLabelText('进入沉浸房间')).toBeNull();
    expect(screen.getByText('沉浸房间')).toBeTruthy();

    await fireEvent.press(screen.getByText('沉浸房间'));
    expect(router.push).toHaveBeenCalledWith('/room');
  });

  it('gives the private diary the same breathing glow as the other three quick entries', () => {
    // Issue 04: diary was breathing:false / glowOpacity 0.18 while the
    // other three quick entries are breathing:true / 0.22. The entries are
    // the single source of truth — Home passes breathing and (in dark mode)
    // glowOpacity straight through to BreathingFeatheredAsset — so assert
    // the production data, not a restyled copy of it. The glow values are
    // only visible through the web gradient on native, so no host-tree
    // query in Jest can observe glowOpacity; the export seam is the honest
    // one (same convention as resolveCapsuleVoiceCancel in capsule.tsx).
    const diary = quickEntries.find((entry) => entry.title === '私密日记');
    expect(diary).toBeDefined();
    expect(diary!.breathing).toBe(true);
    expect(diary!.glowOpacity).toBe(0.22);

    // The other three quick entries must stay untouched.
    for (const title of ['玩偶灯语', '情感胶囊', '沉浸房间']) {
      const entry = quickEntries.find((e) => e.title === title);
      expect(entry).toBeDefined();
      expect(entry!.breathing).toBe(true);
      expect(entry!.glowOpacity).toBe(0.22);
    }
  });

  it('shows only Immersive Room and Common Memories on Explore screen', async () => {
    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <PrototypeProvider>
          <ExploreScreen />
        </PrototypeProvider>
      </SafeAreaProvider>,
    );

    expect(screen.getByText('沉浸房间')).toBeTruthy();
    expect(screen.getByText('共同回忆')).toBeTruthy();
    expect(screen.queryByText('剧情游戏')).toBeNull();
    expect(screen.queryByText('关系沙盘')).toBeNull();

    await fireEvent.press(screen.getByText('共同回忆'));
    expect(router.push).toHaveBeenCalledWith('/memories');
  });
});
