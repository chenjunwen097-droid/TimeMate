import { afterEach, expect, jest, test } from '@jest/globals';
import { act, type ReactElement } from 'react';
import { Dimensions, Platform, StyleSheet } from 'react-native';
import { createRoot, type Root, type TestInstance } from 'test-renderer';
import ProfileScreen from '../app/(tabs)/profile';
import ExploreScreen from '../app/(tabs)/explore';
import MessagesScreen from '../app/(tabs)/messages';
import { FloatingTabBar } from '../src/components/FloatingTabBar';
import { PushProvider } from '../src/providers/PushProvider';
import { ThemeContext, type ThemeMode } from '../src/theme';

jest.setTimeout(30000);
jest.mock('expo-router', () => ({ useRouter: () => ({}), useFocusEffect() {} }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }),
}));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => require('react-native').View }));
jest.mock('react-native-reanimated', () => ({ useReducedMotion: () => true }));
jest.mock('../src/room/roomAssets', () => ({ ROOM_OVERVIEW_COVER: { uri: 'room.webp' } }));
jest.mock('../assets/dark/warm-glass/memory-deck-3d.png', () => ({ uri: 'memory-deck-3d.png' }));
jest.mock('../assets/dark/warm-glass/review-dialogue.png', () => ({ uri: 'dark-dialogue.png' }));
jest.mock('../assets/dark/warm-glass/archive-book.png', () => ({ uri: 'dark-book.png' }));
jest.mock('../src/components', () => ({
  Screen: require('react-native').View,
  ...require('../src/components/GlassSurface'),
}));
const mockAuth = { tier: 'paired', user: { id: 'me', nickname: '汶', email: 'chenlong@example.com' } };
jest.mock('../src/providers', () => ({
  useAuth: () => mockAuth,
  useCouple: () => ({ couple: { partnerNickname: '小音' } }),
  useGuardReview: () => ({ guardStatus: 'active', isGuestExample: false, preferences: [] }),
  usePartnerChat: () => ({ messages: [
    { messageType: 'capsule', content: '未拆封内容', createdAt: '2026-12-25T15:49:00Z' },
  ] }),
  useCommonMemories: () => ({
    stats: { total: 4, statusCardCount: 1, capsuleCount: 0, favoriteCount: 3,
      latestItem: { title: '希望下次再见面', createdAt: '2026-12-24T09:53:00Z' } },
  }),
}));
jest.mock('../src/providers/AuthProvider', () => ({ useAuth: () => mockAuth }));
const mockRequest = jest.fn(async (_request: unknown) => ({}));
const mockGetId = jest.fn<() => Promise<string | null>>(async () => null);
jest.mock('../src/auth/authClient', () => ({
  getConfiguredAuthClient: () => ({ apiClient: { request: mockRequest } }),
}));
jest.mock('../src/push/jpushBridge', () => ({
  addPushOpenedListener: () => () => {},
  requestNotificationPermission: async () => true,
  getJPushRegistrationId: () => mockGetId(),
}));

let root: Root;
async function render(page: ReactElement, mode: ThemeMode = 'dark') {
  root = createRoot();
  await act(async () => root.render(
    <ThemeContext.Provider value={{ mode, setMode() {}, toggleMode() {} }}>
      {page}
    </ThemeContext.Provider>,
  ));
  return root.container;
}
afterEach(async () => {
  await act(async () => root.unmount());
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

const textOf = (page: TestInstance) => page.queryAll(node =>
  node.children.some(child => typeof child === 'string'),
).map(node => node.children.join('')).join(' ');

test('dark profile masks the email while keeping the pairing and cooldown guidance', async () => {
  const page = await render(<PushProvider><ProfileScreen /></PushProvider>);
  expect(textOf(page)).toContain('chen•••@example.com');
  expect(textOf(page)).not.toContain('chenlong@example.com');
  expect(textOf(page)).toMatch(/已配对.*已与 小音 连结.*进入 30 天冷静期.*解除伴侣绑定/);
});

test('a failed push registration hides its code and can be retried from the dark profile', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  mockGetId.mockResolvedValueOnce(null).mockResolvedValueOnce('phone-id');
  const page = await render(<PushProvider><ProfileScreen /></PushProvider>);
  expect(textOf(page)).toContain('未连接 · 重试');
  expect(textOf(page)).not.toContain('no-registration-id');
  const press = async (label: string) => {
    const [button] = page.queryAll(node => node.props.accessibilityLabel === label);
    await act(async () => button.props.onClick({}));
  };
  await press('消息推送详情');
  expect(textOf(page)).toContain('no-registration-id');
  await press('重试消息推送');
  expect(mockRequest).toHaveBeenCalledWith({
    method: 'POST', path: '/api/v1/push/devices',
    body: { registration_id: 'phone-id', platform: 'android' },
  });
  expect(textOf(page)).toContain('已注册');
  expect(textOf(page)).not.toContain('重试');
});

test('an unsupported platform explains push availability without offering a retry', async () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  const page = await render(<PushProvider><ProfileScreen /></PushProvider>);
  expect(textOf(page)).toContain('暂不支持 · 查看详情');
  expect(textOf(page)).not.toContain('unsupported-platform');
  const [details] = page.queryAll(node => node.props.accessibilityLabel === '消息推送详情');
  await act(async () => details.props.onClick({}));
  expect(textOf(page)).toContain('当前平台不支持系统推送');
  expect(textOf(page)).not.toContain('重试');
  expect(mockGetId).not.toHaveBeenCalled();
});

test('the active dark tab uses a brown icon over gold and an ivory label below it', async () => {
  const routes = ['index', 'explore', 'messages', 'profile'].map(name => ({ key: name, name }));
  const navigate = jest.fn();
  const page = await render(<FloatingTabBar state={{ index: 2, routes }} descriptors={{}} navigateToTab={navigate} />);
  const tabs = page.queryAll(node => node.props.accessibilityRole === 'tab');
  expect(tabs.map(tab => tab.props.accessibilityState.selected)).toEqual([false, false, true, false]);
  const icons = tabs.map(tab => tab.queryAll(node => node.props.strokeWidth != null)[0]);
  expect(icons.map(icon => icon.props.color)).toEqual(['#D7B6A4', '#D7B6A4', '#29170F', '#D7B6A4']);
  expect(icons[2].props.size).toBe(24);
  const [label] = tabs[2].queryAll(node => node.children.includes('messages'));
  expect(StyleSheet.flatten(label.props.style).color).toBe('#FFF4E9');
  await act(async () => tabs[1].props.onClick({}));
  expect(navigate).toHaveBeenCalledWith('explore');
});

test('the dark profile keeps settings in a readable column above the bar at double text size', async () => {
  jest.spyOn(Dimensions, 'get').mockReturnValue({ width: 844, height: 390, fontScale: 2, scale: 2 });
  const page = await render(<PushProvider><ProfileScreen /></PushProvider>);
  const [scroll] = page.queryAll(node => node.props.contentContainerStyle != null);
  expect(StyleSheet.flatten(scroll.props.contentContainerStyle)).toMatchObject({
    maxWidth: 632, paddingHorizontal: 16, alignSelf: 'center', paddingBottom: 142,
  });
  const [status] = page.queryAll(node => node.children.includes('深夜暖灯'));
  expect(StyleSheet.flatten(status.props.style).maxWidth).toBe('54%');
});

test('dark Explore gives the memory deck depth at its natural size and keeps the latest item', async () => {
  const page = await render(<ExploreScreen />);
  const [card] = page.queryAll(node => node.props.accessibilityLabel === '翻开共同回忆');
  const [deck] = card.queryAll(node => node.props.source?.uri === 'memory-deck-3d.png');
  expect(deck?.props.resizeMode).toBe('contain');
  expect(deck.props.accessible).toBe(false);
  expect(StyleSheet.flatten(deck.props.style).transform).toBeUndefined();
  expect(StyleSheet.flatten(deck.parent!.props.style).filter).toContain('drop-shadow');
  for (const label of ['状态卡片 1', '最近珍藏']) {
    const [text] = card.queryAll(node => node.children.includes(label));
    const surface = label === '最近珍藏' ? text.parent!.parent! : text.parent!;
    expect(StyleSheet.flatten(surface.props.style).boxShadow).toContain('inset');
  }
  expect(textOf(card)).toMatch(/共 4 条珍藏.*状态卡片 1.*情感胶囊 0.*收藏的话 3.*希望下次再见面.*12\/24 17:53/);
});

test('dark Messages pairs each support action with its own illustration and privacy guidance', async () => {
  const page = await render(<MessagesScreen />);
  const entry = (label: string) => page.queryAll(node => node.props.accessibilityLabel === label)[0];
  const review = entry('打开沟通复盘');
  const archive = entry('打开相处档案');
  expect(textOf(review)).toMatch(/沟通复盘.*守护已开启.*默认仅自己可见 · 不打分.*查看复盘/);
  expect(textOf(archive)).toMatch(/相处档案.*个人偏好仅自己可见.*打开档案/);
  expect(textOf(page)).not.toMatch(/0 条|未拆封内容/);
  expect(textOf(page)).toContain('[情感胶囊]');
  expect(review.queryAll(node => node.props.source?.uri === 'dark-dialogue.png')).toHaveLength(1);
  expect(archive.queryAll(node => node.props.source?.uri === 'dark-book.png')).toHaveLength(1);
});
