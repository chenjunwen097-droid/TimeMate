import { expect, jest, test } from '@jest/globals';
import { createElement } from 'react';
import ExploreScreen from '../app/(tabs)/explore';
import MessagesScreen from '../app/(tabs)/messages';
import ProfileScreen from '../app/(tabs)/profile';
import { ThemeContext, type ThemeMode } from '../src/theme';

// Render what the Web client exposes, substituting only the native shell and session.
const { renderToStaticMarkup } = require('react-dom/server');
jest.mock('react-native', () => ({
  ...require('react-native-web'),
  TurboModuleRegistry: jest.requireActual<typeof import('react-native')>('react-native').TurboModuleRegistry,
}));
jest.mock('expo-router', () => ({ useRouter: () => ({}), useFocusEffect: () => {} }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: () => null }));
jest.mock('../src/components/AppIcon', () => ({ AppIcon: () => null, AppIconTile: () => null }));
jest.mock('../src/providers/PushProvider', () => ({
  usePush: () => ({ pushStatus: { kind: 'failed', reason: 'no-registration-id' } }),
}));
jest.mock('lucide-react-native', () => ({
  ArrowRight: () => null, Image: () => null, ChevronRight: () => null,
}));
jest.mock('../src/room/roomAssets', () => ({ ROOM_OVERVIEW_COVER: { uri: 'room.webp' } }));
jest.mock('../src/components', () => {
  const { Fragment } = require('react');
  const shell = ({ children }: { children: React.ReactNode }) => children;
  return { Screen: Fragment, GlassSurface: shell };
});
let mockGuardStatus = 'active';
jest.mock('../src/providers', () => ({
  useAuth: () => ({ tier: 'paired', user: { nickname: '汶', email: 'chenlong@example.com' } }),
  useCouple: () => ({ couple: { partnerNickname: '小音' } }),
  useGuardReview: () => ({ guardStatus: mockGuardStatus, preferences: [], isGuestExample: false }),
  usePartnerChat: () => ({ messages: [
    { messageType: 'capsule', content: '未拆封内容', createdAt: '2026-12-25T15:49:00Z' },
  ] }),
  useCommonMemories: () => ({
    stats: { total: 3, statusCardCount: 2, capsuleCount: 1, favoriteCount: 0,
      latestItem: { title: '散步的傍晚', createdAt: '2026-12-25T16:47:00Z' } },
  }),
}));

function renderTab(tab: React.ComponentType, mode: ThemeMode = 'light'): string {
  const value = { mode, setMode: () => {}, toggleMode: () => {} };
  return renderToStaticMarkup(createElement(ThemeContext.Provider, { value }, createElement(tab)));
}

test('探索 exposes two clearly headed destinations and actual memory counts and latest time', () => {
  const page = renderTab(ExploreScreen);
  expect(page).toMatch(/<h1[^>]*>一起探索<\/h1>/);
  expect(page).toMatch(/进入沉浸房间.*沉浸房间.*推门进入.*翻开共同回忆.*共 3 条珍藏/);
  expect(page).toMatch(/状态卡片 2.*情感胶囊 1.*收藏的话 0.*最近珍藏.*散步的傍晚.*12\/26 00:47/);
});

test('消息 names the active guard only with mutual consent and keeps capsule previews private', () => {
  const active = renderTab(MessagesScreen);
  expect(active).toMatch(/沟通复盘.*守护已开启.*默认仅自己可见 · 不打分.*查看复盘/);
  expect(active).toMatch(/小音.*23:49.*\[情感胶囊\]/);
  expect(active).not.toContain('未拆封内容');
  expect(active).not.toContain('0 条');
  mockGuardStatus = 'waiting_partner';
  const pending = renderTab(MessagesScreen);
  expect(pending).toContain('待伴侣同意');
  expect(pending).not.toContain('守护已开启');
});

test('我的 masks the account email on the light profile, preserving pairing and cooldown guidance', () => {
  const page = renderTab(ProfileScreen);
  expect(page).toContain('chen•••@example.com');
  expect(page).not.toContain('chenlong@example.com');
  expect(page).toMatch(/已配对.*已与 小音 连结.*进入 30 天冷静期.*解除伴侣绑定/);
  expect(page).not.toContain('访客本地体验');
  expect(page).toMatch(/产品设置.*外观主题切换.*晨光.*麦麦守护与偏好.*账号与安全.*消息推送.*连接玩偶/);
  expect(renderTab(ProfileScreen, 'dark')).toContain('深夜暖灯');
});

test('消息推送 keeps a failed registration visible and defers the technical reason to details', () => {
  const page = renderTab(ProfileScreen);
  expect(page).toContain('注册失败 · 查看详情');
  expect(page).not.toContain('no-registration-id');
  const dark = renderTab(ProfileScreen, 'dark');
  expect(dark).toContain('未连接 · 查看详情');
  expect(dark).not.toContain('no-registration-id');
});
