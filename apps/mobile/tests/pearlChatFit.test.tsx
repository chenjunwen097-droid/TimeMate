import { afterEach, expect, jest, test } from '@jest/globals';
import { act, type ReactElement, type ReactNode } from 'react';
import { Dimensions, StyleSheet, View } from 'react-native';
import { createRoot, type Root, type TestInstance } from 'test-renderer';
import ConversationScreen from '../app/conversation';
import { MessageBubble } from '../src/components/conversation/MessageBubble';
import { MaMaiSheet } from '../src/components/conversation/MaMaiSheet';
import { MaMaiChatContent } from '../src/mamai/MaMaiChatContent';
import { mapApiMessageToChatMessage } from '../src/state/partnerChatClient';
import { ThemeContext, type ThemeMode } from '../src/theme';

jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('expo-audio', () => ({ RecordingPresets: {}, useAudioRecorder: () => ({}) }));
jest.mock('expo-secure-store', () => ({ getItemAsync: async () => null }));
jest.mock('expo-video', () => ({}));
const mockPush = jest.fn();
const mockInvite = jest.fn<() => Promise<boolean>>().mockResolvedValue(true);
let mockPartnerName = '安';
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }), useLocalSearchParams: () => ({}) }));
jest.mock('../src/components', () => ({
  ...require('../src/components/Buttons'),
  ...require('../src/components/GlassSurface'),
  ...require('../src/components/Screen'),
}));
jest.mock('../src/providers', () => ({
  useAuth: () => ({
    tier: 'paired', user: { id: 'me' }, couple: { id: 'pair' }, requestAccess: () => ({ outcome: 'allow' }),
  }),
  useCouple: () => ({ couple: { id: 'pair' } }),
  useGlobalRealtime: () => ({ status: 'connected' }),
  usePartnerChat: () => ({
    messages: [], viewerId: 'me', partnerName: mockPartnerName, sendBilateralInviteMessage: mockInvite,
  }),
}));
jest.mock('../src/providers/AuthProvider', () => ({ useAuth: () => ({ tier: 'guest' }) }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 32, bottom: 48, left: 0, right: 0 }),
}));
jest.mock('react-native-keyboard-controller', () => ({
  KeyboardController: { dismiss: () => {} },
  useReanimatedKeyboardAnimation: () => ({ height: { value: -300 }, progress: { value: 1 } }),
}));
jest.mock('react-native-reanimated', () => ({
  Easing: { out: (curve: unknown) => curve },
  createAnimatedComponent: (view: unknown) => view,
  useSharedValue: (value: number) => ({ value }),
  useAnimatedStyle: (read: () => unknown) => read(),
  useAnimatedReaction: () => {},
  withTiming: (value: number) => value,
}));
jest.mock('react-native-gesture-handler', () => {
  const pan = new Proxy({}, { get: () => () => pan });
  return { Gesture: { Pan: () => pan }, GestureDetector: ({ children }: { children: ReactNode }) => children };
});

let root: Root;
async function render(child: ReactElement, mode: ThemeMode = 'light') {
  root = createRoot();
  await act(async () => root.render(
    <ThemeContext.Provider value={{ mode, setMode() {}, toggleMode() {} }}>
      {child}
    </ThemeContext.Provider>,
  ));
  return root.container;
}
afterEach(async () => {
  await act(async () => root.unmount());
  mockPartnerName = '安';
  mockPush.mockClear();
  mockInvite.mockClear();
  jest.restoreAllMocks();
});

const message = mapApiMessageToChatMessage({ id: '1', senderId: 'partner', content: '你好' });
const style = (node: TestInstance) => StyleSheet.flatten(node.props.style);

test.each([
  ['image', '查看图片', 'file:///photo.jpg'],
  ['image', '查看图片', null],
  ['video', '播放视频', null],
] as const)('%s preview (%s, %s) fits a narrow bubble without enlarging wide previews', async (messageType, label, mediaUrl) => {
  const page = await render(
    <View style={{ width: 320 }}>
      <MessageBubble message={{ ...message, messageType, mediaUrl }} viewerId="me" />
    </View>,
  );
  const [button] = page.queryAll(node => node.props.accessibilityLabel === label);
  const preview = style(button.children[0] as TestInstance);
  // On a 320 dp screen only about 201 dp remain inside the light bubble.
  expect(preview.width).toBe(220);
  expect(preview.maxWidth).toBe('100%');
});

test('long attachment names yield space to the folder icon and truncate to one line', async () => {
  const fileName = '很长的旅行计划'.repeat(8) + '.pdf';
  const page = await render(
    <View style={{ width: 320 }}>
      <MessageBubble message={{ ...message, messageType: 'file', fileName }} viewerId="me" />
    </View>,
  );
  const [name] = page.queryAll(node => node.children.includes(fileName));
  expect(name.props.numberOfLines).toBe(1);
  expect(style(name.parent!).flexShrink).toBe(1);
});

test.each(['light', 'dark'] as const)('%s MaMai drawer accounts for the navigation bar just once when the keyboard opens', async mode => {
  const page = await render(
    <MaMaiSheet visible showHeader={false} onClose={jest.fn()}>
      <MaMaiChatContent variant="sheet" />
    </MaMaiSheet>,
    mode,
  );
  // A 300 dp keyboard already includes the 48 dp gesture / navigation area.
  expect(page.queryAll(node => style(node)?.paddingBottom === 48)).toHaveLength(1);
  expect(page.queryAll(node => style(node)?.height === 252)).toHaveLength(1);
}, 20000);

async function openMediationChoices(mode: ThemeMode = 'light') {
  const page = await render(<ConversationScreen />, mode);
  const control = (label: string) => page.queryAll(node => node.props.accessibilityLabel === label)[0];
  for (const label of ['工具面板', '双边沟通']) {
    const button = control(label);
    await act(async () => button.props.onClick({ currentTarget: button, target: button }));
  }
  return control;
}

test('bilateral chat explains what the partner will receive on each choice before tapping', async () => {
  const control = await openMediationChoices();
  for (const [label, description] of [
    ['自己先用', '不发邀请，只发送你确认的消息'],
    ['邀请 安 一起进入', '对方会在聊天里收到一张邀请卡'],
  ]) {
    const option = control(label);
    expect(option.queryAll(node => node.children.includes(description))).toHaveLength(1);
    expect(option.props.accessibilityRole).toBe('button');
    expect(option.props.accessibilityHint).toBe(description);
  }
}, 20000);

test('bilateral chat options keep Cancel above the system navigation buttons', async () => {
  const control = await openMediationChoices();
  const cancel = control('取消');
  const options = control('关闭双边沟通选项').parent!;
  const [scroll] = options.queryAll(node => node.props.contentContainerStyle);
  expect(StyleSheet.flatten(scroll.props.contentContainerStyle).paddingBottom).toBe(48);
  await act(async () => cancel.props.onClick({ currentTarget: cancel, target: cancel }));
  expect(control('自己先用')).toBeUndefined();
  expect(mockInvite).not.toHaveBeenCalled();
  expect(mockPush).not.toHaveBeenCalled();
}, 20000);

test.each([
  ['light', 'solo', 0],
  ['light', 'bilateral', 1],
  ['dark', 'solo', 0],
  ['dark', 'bilateral', 1],
] as const)('%s chat at 320dp keeps the full invitation label and only auto-opens solo (%s)', async (mode, route, invites) => {
  jest.spyOn(Dimensions, 'get').mockReturnValue({ width: 320, height: 568, scale: 2, fontScale: 2 });
  mockPartnerName = '今天也想一起去海边散步的小安';
  const control = await openMediationChoices(mode);
  const label = `邀请 ${mockPartnerName} 一起进入`;
  const invite = control(label);
  const [title] = invite.queryAll(node => node.children.includes(label));
  expect(title.props.numberOfLines).toBeUndefined();
  expect(mockInvite).not.toHaveBeenCalled();
  const choice = route === 'solo' ? control('自己先用') : invite;
  await act(async () => choice.props.onClick({ currentTarget: choice, target: choice }));
  if (route === 'solo') {
    expect(mockPush).toHaveBeenCalledWith('/mediation?mode=solo');
  } else {
    expect(mockPush).not.toHaveBeenCalled();
  }
  expect(mockInvite).toHaveBeenCalledTimes(invites);
  expect(control('自己先用')).toBeUndefined();
}, 20000);

test.each([
  { width: 360, height: 740, fontScale: 1, headerHeight: 63 },
  { width: 320, height: 568, fontScale: 1.6, headerHeight: 84 },
])('opening MaMai leaves the partner header visible at $width dp and $fontScale text scale', async ({ width, height, fontScale, headerHeight }) => {
  jest.spyOn(Dimensions, 'get').mockReturnValue({ width, height, scale: 2, fontScale });
  const page = await render(<ConversationScreen />);
  const [open] = page.queryAll(node => node.props.accessibilityLabel === '打开麦麦');
  await act(async () => open.parent!.props.onLayout?.({ nativeEvent: { layout: { height: headerHeight } } }));
  await act(async () => open.props.onClick({ currentTarget: open, target: open }));
  const [backdrop] = page.queryAll(node => node.props.accessibilityLabel === '关闭麦麦抽屉');
  const drawer = style(backdrop.parent!.children[1] as TestInstance);
  const availableHeight = height - 32 - headerHeight;
  expect(drawer.height).toBeLessThanOrEqual(availableHeight);
  expect(drawer.height).toBeGreaterThanOrEqual(Math.min(availableHeight, Math.round(0.85 * height)));
}, 20000);

test.each([
  { mode: 'dark', width: 320, fontScale: 1, stacked: true },
  { mode: 'dark', width: 360, fontScale: 1, stacked: true },
  { mode: 'dark', width: 390, fontScale: 1.3, stacked: true },
  { mode: 'dark', width: 430, fontScale: 1, stacked: false },
  { mode: 'light', width: 320, fontScale: 1, stacked: true },
  { mode: 'light', width: 360, fontScale: 1, stacked: false },
] as const)('$mode MaMai keeps the title clear at $width dp and font scale $fontScale', async ({ mode, width, fontScale, stacked }) => {
  jest.spyOn(Dimensions, 'get').mockReturnValue({ width, height: 740, scale: 2, fontScale });
  const page = await render(<MaMaiChatContent />, mode);
  const [subtitle] = page.queryAll(node => node.children.includes('你的私密关系助手'));
  const [topic] = page.queryAll(node => node.props.accessibilityLabel === '新话题');
  const [settings] = page.queryAll(node => node.props.accessibilityLabel === '守护与偏好');
  expect(topic.parent).toBe(settings.parent);
  expect(style(topic.parent!).width === '100%').toBe(stacked);
  expect(style(subtitle).flexShrink).toBe(1);
  if (stacked) expect(style(topic.parent!.parent!).flexWrap).toBe('wrap');
}, 20000);
