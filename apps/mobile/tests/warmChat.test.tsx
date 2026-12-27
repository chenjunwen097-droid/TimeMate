import { afterEach, expect, jest, test } from '@jest/globals';
import { act, type ReactElement, type ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import { createRoot, type Root, type TestInstance } from 'test-renderer';
import ConversationScreen from '../app/conversation';
import MediationScreen from '../app/mediation';
import { MessageActionSheet } from '../src/components/conversation/MessageActionSheet';
import { MessageComposer } from '../src/components/composer';
import { MaMaiChatContent } from '../src/mamai/MaMaiChatContent';
import type { MaMaiClient } from '../src/mamai/mamaiClient';
import { MessageBubble } from '../src/components/conversation/MessageBubble';
import { mapApiMessageToChatMessage } from '../src/state/partnerChatClient';
import { ThemeContext } from '../src/theme';

jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('expo-audio', () => ({ RecordingPresets: {}, useAudioRecorder: () => ({}) }));
jest.mock('expo-secure-store', () => ({ getItemAsync: async () => null }));
jest.mock('expo-video', () => ({}));
let mockBilateral = false;
jest.mock('expo-router', () => ({
  useRouter: () => ({}),
  useLocalSearchParams: () => mockBilateral ? { mode: 'bilateral' } : { draft: '今天想见你' },
}));
jest.mock('../src/auth/authClient', () => ({
  getConfiguredAuthClient: () => ({
    apiClient: { request: async () => ({
      gentle_draft: '我想和你待一会儿。',
      empathy_draft: '如果方便，今天可以见面吗？',
      emotion_detected: '这句话表达着想靠近对方的心意。',
      can_send_original_directly: true,
    }) },
  }),
}));
jest.mock('../src/components', () => ({
  ...require('../src/components/Buttons'),
  ...require('../src/components/GlassSurface'),
  ...require('../src/components/Screen'),
  LocalDemoBanner: () => null,
}));
const mockHistory = ['10:00', '10:02', '10:07'].map((time, index) => mapApiMessageToChatMessage({
  id: String(index), senderId: 'partner', content: '慢慢聊', createdAt: `2026-12-25T${time}:00+08:00`,
}));
jest.mock('../src/providers', () => ({
  useAuth: () => ({ tier: 'paired', user: { id: 'me' }, couple: { id: 'pair' } }),
  useCouple: () => ({ couple: { id: 'pair' } }),
  useGlobalRealtime: () => ({ status: 'connected' }),
  usePartnerChat: () => ({ messages: mockBilateral ? [] : mockHistory, viewerId: 'me', partnerName: '安' }),
}));
jest.mock('../src/providers/AuthProvider', () => ({ useAuth: () => ({ tier: 'paired' }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 32, bottom: 48 }) }));
jest.mock('react-native-keyboard-controller', () => ({
  KeyboardController: { dismiss: () => {} },
  KeyboardAwareScrollView: require('react-native').ScrollView,
  useReanimatedKeyboardAnimation: () => ({ height: { value: 0 }, progress: { value: 0 } }),
}));
jest.mock('react-native-reanimated', () => ({
  Easing: { out: (curve: unknown) => curve },
  createAnimatedComponent: (view: unknown) => view,
  useSharedValue: (value: number) => ({ value }),
  useAnimatedStyle: () => ({}),
  useAnimatedReaction: () => {},
  withTiming: (value: number) => value,
}));
jest.mock('react-native-gesture-handler', () => {
  const pan = new Proxy({}, { get: () => () => pan });
  return { Gesture: { Pan: () => pan }, GestureDetector: ({ children }: { children: ReactNode }) => children };
});

let root: Root;
async function render(child: ReactElement) {
  root = createRoot();
  await act(async () => root.render(
    <ThemeContext.Provider value={{ mode: 'dark', setMode() {}, toggleMode() {} }}>
      {child}
    </ThemeContext.Provider>,
  ));
  return root.container;
}
afterEach(async () => {
  await act(async () => root.unmount());
  mockBilateral = false;
});
const style = (node: TestInstance) => StyleSheet.flatten(node.props.style);
const tap = (node: TestInstance) => act(async () => node.props.onClick({ currentTarget: node, target: node }));
const message = mapApiMessageToChatMessage({ id: 'hello', senderId: 'partner', content: '晚安' });

test('dark partner chat distinguishes smoke-brown incoming and rosewood outgoing bubbles at the same width', async () => {
  const page = await render(<>
    <MessageBubble message={message} viewerId="me" />
    <MessageBubble message={{ ...message, senderId: 'me' }} viewerId="me" />
  </>);
  const bubbles = page.queryAll(node => node.props.accessibilityLabel === '消息，长按查看操作，左滑引用回复');
  expect(bubbles.map(node => style(node).backgroundColor)).toEqual(['rgba(71,49,44,0.82)', 'rgba(120,75,63,0.75)']);
  for (const node of bubbles) {
    expect(style(node.parent!).maxWidth).toBe('78%');
    expect(style(node).borderRadius).toBe(18);
  }
});

test('dark chat keeps the 44dp multiline field, readable hint and glass controls when opening tools', async () => {
  const page = await render(<MessageComposer value="" onChangeText={jest.fn()} onSendText={jest.fn()} />);
  const [field] = page.queryAll(node => node.props.placeholder === '说点什么…');
  expect(style(field)).toMatchObject({ minHeight: 44, borderRadius: 22, backgroundColor: 'rgba(94,58,48,0.72)' });
  expect(field.props.placeholderTextColor).toBe('#D2B4A3');
  expect(page.queryAll(node => node.props.accessibilityLabel === '发送')).toHaveLength(0);
  const [tools] = page.queryAll(node => node.props.accessibilityLabel === '工具面板');
  await tap(tools);
  const [mediation] = page.queryAll(node => node.props.accessibilityLabel === '双边沟通');
  expect(style(mediation)).toMatchObject({ paddingVertical: 14, borderRadius: 18, borderWidth: 1 });
});

test('a dark MaMai starter stays editable and the confirmed reply uses selectable matte reading glass', async () => {
  const sendMessage = jest.fn<MaMaiClient['sendMessage']>(async () => ({
    text: '我在听。', conversationId: 'topic', messageId: 'message', clientRequestId: 'request',
    structuredBlocks: [], safetyCard: false, viaReplay: false,
  }));
  const page = await render(<MaMaiChatContent client={{ sendMessage }} />);
  const prompt = '今天有点想 TA，但不知道怎么开口';
  const [starter] = page.queryAll(node => node.children.includes(prompt));
  const glints = (surface: TestInstance) => surface.queryAll(node => node.parent?.props.testID === 'warm-reflections')
    .map(node => style(node).opacity);
  const [starterGlint] = glints(starter.parent!);
  await tap(starter.parent!);
  expect(sendMessage).not.toHaveBeenCalled();
  const [send] = page.queryAll(node => node.props.accessibilityLabel === '发送');
  await tap(send);
  expect(sendMessage).toHaveBeenCalledTimes(1);
  const [answer] = page.queryAll(node => node.children.includes('我在听。'));
  expect(answer.props.selectable).toBe(true);
  expect(style(answer.parent!)).toMatchObject({ backgroundColor: 'rgba(61,41,37,0.90)', maxWidth: '82%' });
  expect(style(answer.parent!).boxShadow).toBeUndefined();
  expect(glints(answer.parent!)).toHaveLength(1);
  const [user] = page.queryAll(node => node.children.includes(prompt));
  expect(style(user.parent!)).toMatchObject({ backgroundColor: 'rgba(120,75,63,0.75)', maxWidth: '78%' });
  expect(starterGlint).toBeGreaterThan(glints(user.parent!)[0]);
});

test('both dark chat entries for MaMai are prominent, including the 44dp private menu action', async () => {
  const page = await render(<>
    <ConversationScreen />
    <MessageActionSheet message={message} viewerId="me" onClose={jest.fn()} onAction={jest.fn()} />
  </>);
  const [entry] = page.queryAll(node => node.props.accessibilityLabel === '打开麦麦');
  expect(style(entry)).toMatchObject({ backgroundColor: 'rgba(117,80,53,0.64)', borderWidth: 1 });
  for (const label of ['引用', '复制', '收藏', '删除', '跟麦麦聊这句']) {
    const [action] = page.queryAll(node => node.props.accessibilityLabel === label);
    expect(style(action).minHeight).toBe(44);
  }
});

test('dark mediation keeps the shared timeline visible above the three private, editable drafts', async () => {
  const page = await render(<MediationScreen />);
  const [send] = page.queryAll(node => node.props.accessibilityLabel === '发送');
  await tap(send);
  const inputs = page.queryAll(node => node.props.accessibilityLabel?.startsWith('编辑'));
  expect(inputs.map(node => node.props.value)).toEqual(['我想和你待一会儿。', '如果方便，今天可以见面吗？', '今天想见你']);
  expect(inputs.map(node => style(node).minHeight)).toEqual([48, 48, 48]);
  expect(page.queryAll(node => node.children.includes('10:00'))).toHaveLength(1);
  expect(page.queryAll(node => node.children.includes('10:02'))).toHaveLength(0);
  expect(page.queryAll(node => node.children.includes('10:07'))).toHaveLength(1);
});

test('the bilateral route alone never certifies partner presence', async () => {
  mockBilateral = true;
  const page = await render(<MediationScreen />);
  const labels = page.queryAll(node => node.children.some(child => typeof child === 'string'))
    .flatMap(node => node.children.filter(child => typeof child === 'string')).join('');
  expect(labels).not.toMatch(/双方都在这里|双边同屏/);
  expect(labels).toContain('草稿仅你可见');
});

test('a sender can explicitly enter from an accepted invitation while a pending invitation remains read-only', async () => {
  const waiting = { ...message, id: 'pending', senderId: 'me', messageType: 'bilateral_invite' } as const;
  const accepted = { ...waiting, id: 'confirmed', invitationAccepted: true };
  const enter = jest.fn();
  const page = await render(<>
    <MessageBubble viewerId="me" message={waiting} onPressInvite={enter} />
    <MessageBubble viewerId="me" message={accepted} onPressInvite={enter} />
  </>);
  const actions = page.queryAll(node => node.props.accessibilityLabel === '进入双边沟通');
  expect(actions).toHaveLength(1);
  expect(page.queryAll(node => node.children.includes('TA 已同意'))).toHaveLength(1);
  expect(page.queryAll(node => node.children.includes('已发出邀请，等待 TA 同意'))).toHaveLength(1);
  expect(enter).not.toHaveBeenCalled();
  await tap(actions[0]);
  expect(enter).toHaveBeenCalledWith(accepted);
});

test('a received invitation names consent before acceptance and only offers entry afterwards', async () => {
  const waiting = { ...message, id: 'incoming', messageType: 'bilateral_invite' } as const;
  const accepted = { ...waiting, id: 'joined', invitationAccepted: true };
  const open = jest.fn();
  const page = await render(<>
    <MessageBubble viewerId="me" message={waiting} onPressInvite={open} />
    <MessageBubble viewerId="me" message={accepted} onPressInvite={open} />
  </>);
  const buttons = page.queryAll(node => node.props.accessibilityRole === 'button');
  expect(buttons.map(node => node.props.accessibilityLabel)).toEqual(['同意并加入', '进入双边沟通']);
  expect(open).not.toHaveBeenCalled();
  await tap(buttons[0]);
  await tap(buttons[1]);
  expect(open.mock.calls).toEqual([[waiting], [accepted]]);
});
