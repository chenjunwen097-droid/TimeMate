import { afterAll, afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { act, type ReactNode } from 'react';
import type { PartnerChatContextValue } from '../src/providers/PartnerChatProvider';
import { mapApiMessageToChatMessage } from '../src/state/partnerChatClient';

// Exercise the real Web controls, with local partner history and no device or network.
const { JSDOM } = require('jsdom');
const dom = new JSDOM('', { url: 'https://timemate.test' });
const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
Object.defineProperty(globalThis, 'window', { configurable: true, value: dom.window });
Object.assign(globalThis, { document: dom.window.document, ShadowRoot: dom.window.ShadowRoot });
afterAll(() => {
  dom.window.close();
  if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
  Reflect.deleteProperty(globalThis, 'document');
  Reflect.deleteProperty(globalThis, 'ShadowRoot');
});

jest.mock('react-native-svg', () => require('react-native-svg/lib/commonjs/elements.web'));
jest.doMock('react-native', () => {
  const native = jest.requireActual<typeof import('react-native')>('react-native');
  const web = require('react-native-web');
  return new Proxy(native, {
    get(target, key) { return key in web ? web[key] : Reflect.get(target, key); },
  });
});
const mockPush = jest.fn();
let mockPathname = '/conversation';
jest.mock('expo-router', () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({ push: mockPush }),
  useLocalSearchParams: () => ({ draft: '今天想见你' }),
}));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: () => null }));
jest.mock('expo-blur', () => ({ BlurView: () => null }));
jest.mock('expo-secure-store', () => ({ getItemAsync: async () => null }));
jest.mock('expo-audio', () => ({ RecordingPresets: {}, useAudioRecorder: () => ({}) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock('react-native-keyboard-controller', () => ({
  KeyboardAwareScrollView: require('react-native-web').ScrollView,
  KeyboardController: { dismiss: () => {} },
  useReanimatedKeyboardAnimation: () => ({ height: { value: 0 }, progress: { value: 0 } }),
}));
jest.mock('react-native-reanimated', () => ({
  Easing: { out: (curve: unknown) => curve },
  cancelAnimation: () => {},
  createAnimatedComponent: (view: unknown) => view,
  useSharedValue: (value: number) => ({ value }),
  useAnimatedStyle: () => ({}),
  useAnimatedReaction: () => {},
  withSpring: (value: number) => value,
}));
jest.mock('react-native-gesture-handler', () => {
  const pan = new Proxy({}, { get: () => () => pan });
  return { Gesture: { Pan: () => pan }, GestureDetector: ({ children }: { children: ReactNode }) => children };
});
jest.mock('../src/components', () => ({
  ...require('../src/components/Buttons'),
  ...require('../src/components/GlassSurface'),
  Screen: ({ children }: { children: ReactNode }) => children,
  LocalDemoBanner: () => null,
}));
jest.mock('../src/components/conversation', () => ({
  ...require('../src/components/conversation/MessageBubble'),
  MediaPreviewModal: () => null,
}));
const mockHistory = ['10:00', '10:02', '10:07'].map((time, index) => mapApiMessageToChatMessage({
  id: String(index), senderId: 'other', content: '慢慢聊', createdAt: `2026-12-25T${time}:00+08:00`,
}));
const mockSend = jest.fn<PartnerChatContextValue['sendConfirmedMediationMessage']>().mockResolvedValue('sent');
jest.mock('../src/auth/authClient', () => ({
  getConfiguredAuthClient: () => ({
    apiClient: { request: async () => ({
      gentle_draft: '我想和你待一会儿。',
      empathy_draft: '如果方便，今天可以见面吗？',
      emotion_detected: '这句话表达着想靠近对方的心意。'.repeat(6),
      can_send_original_directly: true,
    }) },
  }),
}));
let mockTier = 'paired';
let mockGuardStatus = 'off';
const mockDismiss = jest.fn();
jest.mock('../src/providers/GuardReviewProvider', () => ({
  useGuardReview: () => ({
    guardStatus: mockGuardStatus,
    overlayState: { activePrompt: {
      evaluationId: 'event', headline: '麦麦轻轻提醒', summary: '慢一点说，给彼此一点时间。',
      primaryCta: '进入双边沟通', partnerInvited: false,
    } },
    dismissConflictOverlay: mockDismiss,
  }),
}));
jest.mock('../src/providers', () => ({
  useAuth: () => ({ tier: mockTier, user: mockTier === 'guest' ? null : { id: 'user' } }),
  useCouple: () => ({ couple: mockTier === 'paired' ? { id: 'pair' } : null }),
  usePartnerChat: () => ({
    messages: mockHistory, viewerId: 'user', partnerName: '安', sendConfirmedMediationMessage: mockSend,
  }),
}));

const { createRoot } = require('react-dom/client');
const { ThemeContext }: typeof import('../src/theme') = require('../src/theme');
const MediationScreen: typeof import('../app/mediation').default = require('../app/mediation').default;
const { MessageActionSheet }: typeof import('../src/components/conversation/MessageActionSheet') =
  require('../src/components/conversation/MessageActionSheet');
const { MaMaiSheet }: typeof import('../src/components/conversation/MaMaiSheet') =
  require('../src/components/conversation/MaMaiSheet');
const { ConflictFloatingOverlay }: typeof import('../src/components/ConflictFloatingOverlay') =
  require('../src/components/ConflictFloatingOverlay');
const container = document.createElement('div');
document.body.appendChild(container);
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  mockPathname = '/conversation';
  mockGuardStatus = 'off';
  mockTier = 'paired';
  mockPush.mockClear();
  mockSend.mockClear();
  root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); });

async function renderLight(child: ReactNode) {
  await act(async () => root.render(
    <ThemeContext.Provider value={{ mode: 'light', setMode() {}, toggleMode() {} }}>
      {child}
    </ThemeContext.Provider>,
  ));
}

test('mediation groups partner messages by the same five-minute breaks as chat', async () => {
  await renderLight(<MediationScreen />);
  expect(container.textContent).toContain('慢慢聊');
  expect(container.textContent).toContain('10:00');
  expect(container.textContent).not.toContain('10:02');
  expect(container.textContent).toContain('10:07');
  const bubbles = container.querySelectorAll('[aria-label="消息，长按查看操作，左滑引用回复"]');
  expect(bubbles).toHaveLength(3);
  for (const bubble of bubbles) {
    const rim = bubble.querySelector('[data-testid="pearl-reflections"]')!;
    const crescent = rim.querySelector('svg')!;
    expect(crescent.getAttribute('height')).toBe('15.5');
    expect(crescent.getAttribute('opacity')).toBe('0.85');
    const path = crescent.querySelector('path')!;
    expect(path.getAttribute('fill')).toBe('white');
    expect(path.hasAttribute('stroke')).toBe(false);
    expect(dom.window.getComputedStyle(rim.firstElementChild).borderTopColor).toBe('rgba(255, 255, 255, 0.39)');
  }
});

test('the private composer starts at one 44 dp line like the other two chats', async () => {
  await renderLight(<MediationScreen />);
  const draft = container.querySelector('textarea')!;
  expect(draft.rows).toBe(1);
  expect(dom.window.getComputedStyle(draft).minHeight).toBe('44px');
});

test('all three rewrites have readable editable text and stay private until confirmation', async () => {
  await renderLight(<MediationScreen />);
  const click = (label: string) => act(async () => {
    container.querySelector<HTMLElement>(`[aria-label="${label}"]`)!.click();
  });
  await click('发送');
  const choices = Array.from(container.querySelectorAll('textarea'));
  expect(choices.map(input => input.value)).toEqual([
    '我想和你待一会儿。', '如果方便，今天可以见面吗？', '今天想见你',
  ]);
  for (const field of choices) {
    expect(dom.window.getComputedStyle(field).minHeight).toBe('48px');
  }
  await click('坚持发原话');
  expect(mockSend).not.toHaveBeenCalled();
  await click('确认发送所选版本');
  expect(mockSend).toHaveBeenCalledWith(expect.objectContaining({ content: '今天想见你' }));
});

test.each([
  ['guest', '去登录', '/(auth)/login?next=%2Fmediation%3Fmode%3Dsolo'],
  ['unpaired', '去配对', '/pairing'],
])('the %s access card labels the room and takes the user to the right next step', async (tier, label, route) => {
  mockTier = tier;
  await renderLight(<MediationScreen />);
  expect(container.querySelector('[role="heading"]')?.textContent).toBe('麦麦温和表达');
  expect(container.textContent).not.toContain('慢慢聊');
  await act(async () => container.querySelector<HTMLElement>(`[aria-label="${label}"]`)!.click());
  expect(mockPush).toHaveBeenCalledWith(route);
});

test('the partner message menu has 44 dp buttons including the private MaMai action', async () => {
  const onAction = jest.fn();
  await renderLight(
    <MessageActionSheet message={mockHistory[0]} viewerId="user" onClose={jest.fn()} onAction={onAction} />,
  );
  for (const label of ['引用', '复制', '收藏', '删除', '跟麦麦聊这句']) {
    const button = document.querySelector<HTMLElement>(`[aria-label="${label}"]`)!;
    expect(button).not.toBeNull();
    expect(dom.window.getComputedStyle(button).minHeight).toBe('44px');
    expect(button.getAttribute('role')).toBe('button');
  }
  await act(async () => document.querySelector<HTMLElement>('[aria-label="跟麦麦聊这句"]')!.click());
  expect(onAction).toHaveBeenCalledWith('mamai_chat', mockHistory[0]);
});

test('the exposed strip above private chat is a named button that closes the drawer', async () => {
  const onClose = jest.fn();
  await renderLight(<MaMaiSheet visible onClose={onClose} showHeader={false}><div>麦麦</div></MaMaiSheet>);
  const button = document.querySelector<HTMLElement>('[aria-label="关闭麦麦抽屉"]')!;
  expect(button.getAttribute('role')).toBe('button');
  await act(async () => button.click());
  expect(onClose).toHaveBeenCalledTimes(1);
});

test('only an active guard shows the reminder and its 44 dp dismiss control', async () => {
  await renderLight(<ConflictFloatingOverlay />);
  expect(container.textContent).toBe('');
  mockGuardStatus = 'active';
  await renderLight(<ConflictFloatingOverlay />);
  const close = container.querySelector<HTMLElement>('[aria-label="收起冲突提醒"]')!;
  expect(dom.window.getComputedStyle(close).width).toBe('44px');
  await act(async () => close.click());
  expect(mockDismiss).toHaveBeenCalledTimes(1);
  expect(mockPush).not.toHaveBeenCalled();
});

test('global reminders keep the room appearance and restore light mode on leaving', async () => {
  const { OverlayTheme } = require('../src/providers/OverlayTheme');
  mockGuardStatus = 'active';
  const prompt = <OverlayTheme><ConflictFloatingOverlay /></OverlayTheme>;
  const closeSize = () => dom.window.getComputedStyle(
    container.querySelector('[aria-label="收起冲突提醒"]')!,
  ).width;
  mockPathname = '/room';
  await renderLight(prompt);
  expect(closeSize()).toBe('30px');
  mockPathname = '/conversation';
  await renderLight(<OverlayTheme><ConflictFloatingOverlay /></OverlayTheme>);
  expect(closeSize()).toBe('44px');
});
