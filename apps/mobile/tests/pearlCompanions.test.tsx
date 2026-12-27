import { afterEach, expect, jest, test } from '@jest/globals';
import { act, type ReactElement } from 'react';
import { StyleSheet } from 'react-native';
import { createRoot, type Root, type TestInstance } from 'test-renderer';
import PairingScreen from '../app/pairing';
import DollConnectScreen from '../app/doll/connect';
import DollLightScreen from '../app/doll/light';
import { initialPauseControl } from '../src/state/device';
import { ThemeContext, type ThemeMode } from '../src/theme';

const mockAuth = {
  tier: 'unpaired', user: { id: 'me' },
  couple: null as { partnerNickname: string; cooldown: { status: string } } | null,
};
jest.mock('../src/providers', () => ({
  useAuth: () => mockAuth,
  useDoll: () => ({ dndEnabled: true, myState: 'home', missPending: false, brightnessPercent: 80 }),
}));
const mockDevice = {
  sessionMode: 'account',
  connectionStatus: 'connected',
  binding: null as { deviceId: string; slot: string } | null,
  deviceStatus: 'offline',
  deviceError: null as string | null,
  canPause: false,
  pause: initialPauseControl(),
  alerts: [],
  refreshDevice: jest.fn(async () => {}),
};
jest.mock('../src/providers/AuthProvider', () => ({ useAuth: () => mockAuth }));
jest.mock('../src/providers/DeviceProvider', () => ({ useDevice: () => mockDevice }));
jest.mock('expo-router', () => ({ useRouter: () => ({}), useFocusEffect: () => {} }));
jest.mock('lucide-react-native', () => ({
  ChevronLeft: () => null, ChevronRight: () => null, Link2: () => null,
  CalendarClock: () => null, Unlink: () => null, RefreshCw: () => null, Moon: () => null,
  Sun: () => null, Check: () => null, Sparkles: () => null,
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../src/components', () => ({
  ...require('../src/components/Screen'),
  ...require('../src/components/GlassSurface'),
  ...require('../src/components/Buttons'),
  ...require('../src/components/DevicePanel'),
  ...require('../src/components/DollGlowDot'),
  ...require('../src/components/DollBigHeart'),
  ...require('../src/components/LocalDemoBanner'),
}));
jest.mock('react-native-gesture-handler', () => ({
  GestureDetector: require('react-native').View,
  Gesture: { Pan: () => ({
    minDistance() { return this; }, hitSlop() { return this; }, runOnJS() { return this; },
    onBegin() { return this; }, onUpdate() { return this; }, onEnd() { return this; },
  }) },
}));

let root: Root;
async function renderPage(page: ReactElement, mode: ThemeMode = 'light') {
  root = createRoot();
  await act(async () => {
    root.render(
      <ThemeContext.Provider value={{ mode, setMode() {}, toggleMode() {} }}>
        {page}
      </ThemeContext.Provider>,
    );
  });
  return root.container;
}
afterEach(async () => {
  await act(async () => root.unmount());
  jest.useRealTimers();
  mockAuth.tier = 'unpaired';
  mockAuth.couple = null;
  mockDevice.binding = null;
});

const textOf = (page: TestInstance) =>
  page.queryAll((node) => node.children.some((child) => typeof child === 'string'))
    .map((node) => node.children.join('')).join(' ');

test('the light pairing form gives the six-digit input its own readable surface', async () => {
  const page = await renderPage(<PairingScreen />);
  const [input] = page.queryAll((node) => node.props.placeholder === '6 位数字邀请码');
  expect(input.props.maxLength).toBe(6);
  expect(StyleSheet.flatten(input.props.style)).toMatchObject({
    position: 'relative',
    minHeight: 48,
  });
}, 20000); // The first Expo render loads native text, modal and SVG on demand.

test('the paired light card identifies the partner and keeps unlinking behind a cancellable warning', async () => {
  mockAuth.tier = 'paired';
  mockAuth.couple = { partnerNickname: '小满', cooldown: { status: 'active' } };
  const page = await renderPage(<PairingScreen />);
  const press = async (label: string) => {
    const [button] = page.queryAll((node) => node.props.accessibilityLabel === label);
    await act(async () => button.props.onClick({}));
  };
  expect(textOf(page)).toContain('当前伴侣：小满');
  expect(textOf(page)).not.toContain('确认解除伴侣绑定？');
  await press('解除伴侣绑定');
  expect(textOf(page)).toContain('满 30 天后共享数据将被清理');
  await press('取消');
  expect(textOf(page)).not.toContain('确认解除伴侣绑定？');
  expect(textOf(page)).toContain('已配对');
});

test('a live channel without a bound doll offers a refresh after loading, never a connected claim', async () => {
  const page = await renderPage(<DollConnectScreen />);
  expect(textOf(page)).toContain('暂未发现绑定的玩偶');
  expect(textOf(page)).not.toMatch(/正在读取|已连接|\/api\/|呼吸引导中/);
  const [refresh] = page.queryAll((node) => node.props.accessibilityLabel === '刷新');
  mockDevice.refreshDevice.mockClear();
  await act(async () => refresh.props.onClick({}));
  expect(mockDevice.refreshDevice).toHaveBeenCalledTimes(1);
});

test('the light panel distinguishes an offline doll from a connected realtime channel', async () => {
  mockDevice.binding = { deviceId: 'D-72', slot: 'B' };
  const page = await renderPage(<DollConnectScreen />);
  expect(textOf(page)).toContain('D-72 · 槽位 B');
  expect(textOf(page)).toContain('设备离线');
  expect(textOf(page)).toContain('实时通道已连接');
  const [pause] = page.queryAll((node) => node.props.accessibilityLabel === '开始呼吸引导');
  expect(pause.props.accessibilityState.disabled).toBe(true);
});

test('light DND keeps the eight lamps legible and the black heart quiet without losing brightness', async () => {
  // Hold the shared breathing clock still while act settles this frame.
  jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
  const page = await renderPage(<DollLightScreen />);
  const control = (label: string) => page.queryAll((node) => node.props.accessibilityLabel === label)[0];
  expect(control('守夜').props.accessibilityState.checked).toBe(true);
  expect(control('想念').props.accessibilityState.selected).toBe(false);
  expect(control('失联').props.accessibilityState.disabled).toBe(true);
  expect(control('灯语亮度滑条').props.accessibilityValue).toEqual({ min: 10, max: 100, now: 80 });
  expect(textOf(page)).toContain('守夜静默中');
  expect(textOf(page)).not.toContain('全黑轮廓');
  for (const label of ['想念', '出门', '睡前', '入睡', '在家', '失联', '待配对', '守夜']) {
    expect(StyleSheet.flatten(control(label).props.style).minHeight).toBeGreaterThanOrEqual(44);
  }
});
