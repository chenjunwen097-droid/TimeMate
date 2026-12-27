import { afterAll, afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import type { MaMaiClient } from '../src/mamai/mamaiClient';
import { mapApiMessageToChatMessage } from '../src/state/partnerChatClient';

// Use the web renderer for the chat and composer, with no native keyboard,
// recorder or network. The same controls are used by the page and drawer.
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
  // The test asset stub has no URL, so RN Web would omit its <img>.
  const Image = () => require('react').createElement('img');
  return new Proxy(native, {
    get(target, key) { return key === 'Image' ? Image : key in web ? web[key] : Reflect.get(target, key); },
  });
});
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: () => null }));
jest.mock('expo-secure-store', () => ({ getItemAsync: async () => null }));
jest.mock('expo-audio', () => ({ RecordingPresets: {}, useAudioRecorder: () => ({}) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
jest.mock('react-native-keyboard-controller', () => ({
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
}));
jest.mock('react-native-gesture-handler', () => {
  const pan = new Proxy({}, { get: () => () => pan });
  return { Gesture: { Pan: () => pan }, GestureDetector: ({ children }: { children: unknown }) => children };
});
let mockTier = 'paired';
const mockGate = jest.fn();
jest.mock('../src/providers/AuthProvider', () => ({
  useAuth: () => ({ tier: mockTier, requestAccess: mockGate }),
}));
jest.mock('../src/components/GlassSurface', () => ({ GlassSurface: () => null }));

const { act, createElement }: typeof import('react') = require('react');
const { createRoot } = require('react-dom/client');
const { MaMaiChatContent }: typeof import('../src/mamai/MaMaiChatContent') = require('../src/mamai/MaMaiChatContent');
const container = document.createElement('div');
document.body.appendChild(container);
let root: ReturnType<typeof createRoot>;
const sendMessage = jest.fn<MaMaiClient['sendMessage']>(async () => ({
  text: '我在听', conversationId: 'topic', messageId: 'message', clientRequestId: 'request',
  structuredBlocks: [], safetyCard: false, viaReplay: false,
}));

beforeEach(() => {
  mockTier = 'paired';
  mockGate.mockClear();
  sendMessage.mockClear();
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
});

async function click(text: string) {
  const element = Array.from(container.querySelectorAll<HTMLElement>('*'))
    .find((node) => node.childElementCount === 0 && node.textContent === text);
  expect(element).toBeDefined();
  await act(async () => element!.click());
}

async function openMaMai() {
  await act(async () => root.render(createElement(MaMaiChatContent, { client: { sendMessage } })));
}

test('light MaMai keeps soft header controls and stable crescent reflections while editing', async () => {
  await openMaMai();
  const control = container.querySelector('[aria-label="新话题"] [data-testid="pearl-reflections"] svg');
  expect(control?.getAttribute('opacity')).toBe('0.65');
  const prompt = '今天有点想 TA，但不知道怎么开口';
  const shine = () => {
    const text = Array.from(container.querySelectorAll('*'))
      .find(node => node.childElementCount === 0 && node.textContent === prompt);
    return text!.parentElement!.querySelector('[data-testid="pearl-reflections"]')!;
  };
  const paths = () => Array.from(shine().querySelectorAll('path'), path => path.getAttribute('d'));
  const crescent = shine().querySelector('svg')!;
  expect(crescent.getAttribute('height')).toBe('17.5');
  expect(crescent.getAttribute('viewBox')).toBe('0 0 32 24');
  const path = crescent.querySelector('path')!;
  expect(path.getAttribute('fill')).toBe('white');
  expect(path.hasAttribute('stroke')).toBe(false);
  expect(path.hasAttribute('stroke-width')).toBe(false);
  const initial = paths();
  expect(initial).toHaveLength(2);
  await click(prompt);
  expect(paths()).toEqual(initial);
});

test('a MaMai starter is editable and is only sent after confirmation', async () => {
  await openMaMai();
  const prompt = '今天有点想 TA，但不知道怎么开口';
  await click(prompt);
  expect(sendMessage).not.toHaveBeenCalled();
  expect(container.querySelector('textarea')?.value).toBe(prompt);
  await click('换一组');
  expect(container.querySelector('textarea')?.value).toBe(prompt);
  await click('发送');
  expect(sendMessage).toHaveBeenCalledTimes(1);
  expect(sendMessage).toHaveBeenCalledWith(expect.objectContaining({ text: prompt }));
});

test('the login gate keeps the guest’s private draft after a blocked send', async () => {
  mockTier = 'guest';
  await openMaMai();
  const prompt = '最近我们聊天总有点紧绷';
  await click(prompt);
  expect(mockGate).not.toHaveBeenCalled();
  await click('发送');
  expect(mockGate).toHaveBeenCalledWith('mamai_chat', '/mamai');
  expect(sendMessage).not.toHaveBeenCalled();
  expect(container.querySelector('textarea')?.value).toBe(prompt);
});

test('both chat composers start with a single-line pearl field that accepts line breaks', async () => {
  await openMaMai();
  const input = container.querySelector('textarea')!;
  expect(input.rows).toBe(1);
  expect(dom.window.getComputedStyle(input).minHeight).toBe('44px');
  expect(container.querySelector('[aria-label="表情面板"]')).toBeNull();
  const { MessageComposer }: typeof import('../src/components/composer') = require('../src/components/composer');
  await act(async () => root.render(createElement(MessageComposer, {
    value: '', onChangeText: jest.fn(), onSendText: jest.fn(),
  })));
  expect(container.querySelector('textarea')?.rows).toBe(1);
  expect(container.querySelector('[aria-label="表情面板"]')).not.toBeNull();
  expect(container.querySelector('[aria-label="工具面板"]')).not.toBeNull();
});

test('a sealed capsule has a distinct warm face and the delivery state stays private', async () => {
  const { MessageBubble }: typeof import('../src/components/conversation/MessageBubble') = require('../src/components/conversation/MessageBubble');
  const message = mapApiMessageToChatMessage({
    id: 'gift', senderId: 'viewer', messageType: 'capsule', content: '未拆不能显示的正文',
    deliveredAt: '2026-12-25T08:00:00Z', capsuleOpenedAt: null,
  });
  await act(async () => root.render(createElement(MessageBubble, {
    message, viewerId: 'viewer', nowMs: Date.parse('2026-12-25T08:01:00Z'),
  })));
  expect(container.textContent).toContain('已送达，等待 TA 亲手拆封');
  expect(container.textContent).not.toContain('未拆不能显示的正文');
  const bubble = container.querySelector('[aria-label="消息，长按查看操作，左滑引用回复"]');
  const style = dom.window.getComputedStyle(bubble);
  expect(style.backgroundColor).toBe('rgba(255, 239, 212, 0.82)');
  expect(style.borderTopLeftRadius).toBe('18px');
});

test('MaMai replies stay selectable and do not repeat the header avatar', async () => {
  await openMaMai();
  expect(container.querySelectorAll('img')).toHaveLength(1);
  await click('最近我们聊天总有点紧绷');
  await click('发送');
  const reply = Array.from(container.querySelectorAll('*'))
    .find((node) => node.childElementCount === 0 && node.textContent === '我在听');
  expect(reply).toBeDefined();
  expect(dom.window.getComputedStyle(reply).userSelect).toBe('text');
  expect(container.querySelectorAll('img')).toHaveLength(1);
});

test('voice mode cannot submit an invisible text draft', async () => {
  await openMaMai();
  const prompt = '今天有点想 TA，但不知道怎么开口';
  await click(prompt);
  const toggle = async (label: string) => act(async () => {
    container.querySelector<HTMLElement>(`[aria-label="${label}"]`)!.click();
  });
  await toggle('切换到语音输入');
  expect(container.querySelector('textarea')).toBeNull();
  expect(container.querySelector('[aria-label="发送"]')).toBeNull();
  await toggle('切换到键盘输入');
  expect(container.querySelector('textarea')?.value).toBe(prompt);
  expect(sendMessage).not.toHaveBeenCalled();
});

test('a MaMai voice turn sends only its transcript and retains the unsent draft', async () => {
  // Substitute only the native recording result. No microphone or STT service.
  const composer: typeof import('../src/components/composer/AgentComposer') =
    require('../src/components/composer/AgentComposer');
  const Agent = composer.AgentComposer;
  const recording = jest.spyOn(composer, 'AgentComposer').mockImplementation((props) =>
    createElement('div', null, createElement(Agent, props), createElement('button', {
      onClick: () => props.onTranscribeVoice?.({ uri: 'file:///mock.m4a', durationMs: 1500 }),
    }, '模拟录音结束')),
  );
  try {
    await act(async () => root.render(createElement(MaMaiChatContent, {
      client: { sendMessage }, transcribeVoice: async () => '单独的语音内容',
    })));
    const prompt = '最近我们聊天总有点紧绷';
    await click(prompt);
    await click('模拟录音结束');
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith(expect.objectContaining({ text: '单独的语音内容' }));
    expect(container.querySelector('textarea')?.value).toBe(prompt);
  } finally {
    recording.mockRestore();
  }
});
