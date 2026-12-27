import { afterEach, expect, jest, test } from '@jest/globals';
import { act, type ReactElement } from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import { createRoot, type Root } from 'test-renderer';
import Edit from '../app/profile/edit';
import Account from '../app/profile/account';
import Settings from '../app/profile/mamai-settings';
import { CapsuleSealSheet } from '../src/components/CapsuleSealSheet';
import { CapsuleUnsealSheet } from '../src/components/CapsuleUnsealSheet';
import { createWelcomeDemoCapsule, maskCapsuleForViewer, type CapsuleRecord } from '../src/state/capsule';
import { AccessCard } from '../src/components/AccessCard';
import Connect from '../app/doll/connect';
import Light from '../app/doll/light';
import Memories from '../app/memories';
import Capsules from '../app/emotion/capsule';
import Preview from '../app/emotion/capsule-result';
import Pairing from '../app/pairing';
import Reset from '../app/(auth)/forgot-password';
import Login from '../app/(auth)/login';
import { ThemeContext } from '../src/theme';

jest.setTimeout(30000);
jest.mock('expo-image-picker', () => ({}));
jest.mock('expo-audio', () => ({ RecordingPresets: { HIGH_QUALITY: {} }, useAudioRecorder: () => ({}) }));
jest.mock('../src/media/transcribeClient', () => ({ transcribeAudioUri: jest.fn() }));
const mockDevice = {
  sessionMode: 'account', pause: {}, alerts: [], binding: null, connectionStatus: 'connected',
  refreshDevice: jest.fn(async () => {}),
};
jest.mock('../src/providers/DeviceProvider', () => ({
  useDevice: () => mockDevice,
}));
jest.mock('../src/providers/AuthProvider', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
jest.mock('react-native-gesture-handler', () => ({
  GestureDetector: require('react-native').View,
  Gesture: { Pan: () => ({
    minDistance() { return this; }, hitSlop() { return this; }, runOnJS() { return this; },
    onBegin() { return this; }, onUpdate() { return this; }, onEnd() { return this; },
  }) },
}));
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({}), useRouter: () => ({}), useFocusEffect: () => {},
}));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('react-native-keyboard-controller', () => ({
  KeyboardAwareScrollView: require('react-native').ScrollView,
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 20, bottom: 24, left: 0, right: 0 }),
}));
jest.mock('../src/components', () => ({
  ...require('../src/components/Buttons'),
  ...require('../src/components/GlassSurface'),
  ...require('../src/components/DevicePanel'),
  ...require('../src/components/DollGlowDot'),
  ...require('../src/components/DollBigHeart'),
  ...require('../src/components/CapsuleArt'),
  ...require('../src/components/CapsuleSealSheet'),
  ...require('../src/components/CapsuleUnsealSheet'),
  LocalDemoBanner: () => null,
  Screen: require('react-native').View,
}));
const mockCapsules: CapsuleRecord[] = [];
jest.mock('../src/providers', () => ({
  useDoll: () => ({ dndEnabled: true, myState: 'home', missPending: false, brightnessPercent: 80 }),
  useCommonMemories: () => ({ items: [], stats: { total: 0 } }),
  useCapsules: () => ({
    capsules: mockCapsules, busyCapsuleIds: new Set(), draft: { content: '草稿正文', scheduleMode: 'immediate' },
  }),
  useGuardReview: () => ({ guardStatus: 'waiting_partner', preferences: [], vocalEmotionEnabled: false }),
  useAuth: () => ({ user: { id: 'me', nickname: '音' }, tier: 'unpaired' }),
}));

let root: Root;
async function open(page: ReactElement, fontScale = 1.6) {
  jest.spyOn(Dimensions, 'get').mockReturnValue({ width: 320, height: 568, scale: 2, fontScale });
  root = createRoot();
  await act(async () => root.render(
    <ThemeContext.Provider value={{ mode: 'dark', setMode() {}, toggleMode() {} }}>
      {page}
    </ThemeContext.Provider>,
  ));
  return root.container;
}
afterEach(async () => {
  await act(async () => root.unmount());
  jest.useRealTimers();
  jest.restoreAllMocks();
  mockCapsules.length = 0;
});

test('dark login keeps the page heading above the form at large text sizes', async () => {
  const page = await open(<Login />);
  const [heading] = page.queryAll(node => node.props.accessibilityRole === 'header');
  expect(heading?.children).toContain('回到 TimeMate');
  expect(StyleSheet.flatten(heading.props.style)).toMatchObject({ fontSize: 24, lineHeight: 34 });
});

test.each([
  [Login, 'you@example.com'], [Reset, '6 位数字'], [Pairing, '6 位数字邀请码'],
] as const)('%p shows a warm focus ring on its dark inset field', async (Page, placeholder) => {
  const page = await open(<Page />);
  const input = () => page.queryAll(node => node.props.placeholder === placeholder)[0];
  const style = () => StyleSheet.flatten(input().props.style);
  expect(style()).toMatchObject({ minHeight: 48, borderRadius: 16, color: '#FFF4E9', position: 'relative' });
  const initial = style().borderColor;
  await act(async () => input().props.onFocus({}));
  expect(style().borderColor).toBe('#FFD17B');
  await act(async () => input().props.onBlur({}));
  expect(style().borderColor).toBe(initial);
});

test.each([
  [<Edit />, 'radio'], [<Login />, 'checkbox'],
] as const)('dark identity forms give every choice a 44dp target', async (form, role) => {
  const page = await open(form);
  const choices = page.queryAll(node => node.props.accessibilityRole === role);
  expect(choices.length).toBeGreaterThan(0);
  for (const choice of choices) {
    const style = StyleSheet.flatten(choice.props.style);
    expect((style.minHeight ?? style.height) + 2 * (choice.props.hitSlop ?? 0)).toBeGreaterThanOrEqual(44);
  }
});

test.each([Account, Settings, Pairing, Connect, Light, Memories, Capsules, Preview])(
  '%p leaves the shared 16dp reading margin on a narrow dark page',
  async Page => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
    const page = await open(<Page />);
    const [scroll] = page.queryAll(node => node.type.includes('ScrollView'));
    expect(StyleSheet.flatten(scroll.props.contentContainerStyle)).toMatchObject({ paddingHorizontal: 16 });
  },
);

test('dark device panel finishes reading and reports an unbound doll on a live channel', async () => {
  const page = await open(<Connect />);
  const copy = page.queryAll(node => node.children.some(child => typeof child === 'string'))
    .map(node => node.children.join('')).join(' ');
  expect(copy).toContain('暂未发现绑定的玩偶');
  expect(copy).not.toMatch(/正在读取|已连接|\/api\//);
  const [refresh] = page.queryAll(node => node.props.accessibilityLabel === '刷新');
  expect(refresh.props.accessibilityState.disabled).toBe(false);
});

test('320dp dark password reset gives the verification action its own line', async () => {
  const page = await open(<Reset />, 1);
  const [button] = page.queryAll(node => node.props.accessibilityLabel === '发送验证码');
  expect(StyleSheet.flatten(button.parent?.props.style).flexDirection).toBe('column');
});

test('320dp sent capsule title fits the measured 114dp beside 已寄出', async () => {
  jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
  mockCapsules.push({
    ...createWelcomeDemoCapsule(), direction: 'sent', isWelcomeDemo: false,
    senderId: 'me', recipientId: 'partner', senderLabel: '我',
  });
  const page = await open(<Capsules />, 1);
  const [, sent] = page.queryAll(node => node.props.accessibilityRole === 'tab');
  await act(async () => sent.props.onClick({}));
  const [title] = page.queryAll(node => node.children.includes('我寄出的情感胶囊'));
  const size = StyleSheet.flatten(title.props.style).fontSize;
  expect(size).toBeGreaterThanOrEqual(14);
  expect('我寄出的情感胶囊'.length * size).toBeLessThanOrEqual(114);
});

const welcome = maskCapsuleForViewer(createWelcomeDemoCapsule(), 'recipient');
test.each([
  ['灯语', <Light />, 24, 34],
  ['回忆', <Memories />, 24, 34],
  ['胶囊', <Capsules />, 24, 34],
  ['试拆封', <Preview />, 24, 34],
  ['登录提示', <AccessCard title="请登录" message="登录后即可使用" primaryLabel="去登录"
    dismissLabel="先看看" onConfirm={jest.fn()} onDismiss={jest.fn()} />, 18, 26],
  ['封存', <CapsuleSealSheet visible onClose={jest.fn()} onPreview={jest.fn()} />, 18, 26],
  ['拆封', <CapsuleUnsealSheet visible capsule={welcome} busy={false} notice={null}
    onClose={jest.fn()} onUnseal={jest.fn()} onArchive={jest.fn()} />, 18, 26],
] as const)('%s keeps the readable dark heading scale on a short phone', async (_, content, fontSize, lineHeight) => {
  jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
  const page = await open(content);
  const [heading] = page.queryAll(node => node.props.accessibilityRole === 'header');
  expect(StyleSheet.flatten(heading.props.style)).toMatchObject({ fontSize, lineHeight, color: '#FFF4E9' });
});

test('the dark letter editor keeps ivory text on a dark inset when composing', async () => {
  const page = await open(<CapsuleSealSheet visible onClose={jest.fn()} onPreview={jest.fn()} />);
  const [letter] = page.queryAll(node => node.props.accessibilityLabel === '信件正文');
  expect(StyleSheet.flatten(letter.props.style)).toMatchObject({
    color: '#FFF4E9', backgroundColor: 'rgba(48,29,25,0.70)', minHeight: 108,
  });
});
