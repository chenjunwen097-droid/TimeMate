import { afterAll, expect, jest, test } from '@jest/globals';
import type { MaskedCapsuleView } from '../src/state/capsule';
import { mapApiMessageToChatMessage } from '../src/state/partnerChatClient';

const { JSDOM } = require('jsdom');
const dom = new JSDOM('', { url: 'https://timemate.test' });
const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
Object.defineProperty(globalThis, 'window', { configurable: true, value: dom.window });
Object.assign(globalThis, { document: dom.window.document });
afterAll(() => {
  dom.window.close();
  if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
  Reflect.deleteProperty(globalThis, 'document');
});

const { act, createElement }: typeof import('react') = require('react');
const { createRoot } = require('react-dom/client');
const mockRequest = jest.fn();
const mockOpenUrl = jest.fn();
jest.mock('../src/auth/authClient', () => ({
  getConfiguredAuthClient: () => ({ apiClient: { request: mockRequest } }),
}));
jest.doMock('react-native', () => {
  const { createElement } = require('react');
  const wrapper = ({ children }: { children?: unknown }) => createElement('div', null, children);
  const overrides = {
    View: wrapper, ScrollView: wrapper, Text: wrapper,
    Pressable: ({ onPress, children }: { onPress?: () => void; children?: unknown }) =>
      createElement('div', { onClick: onPress }, children),
    Modal: ({ visible, children }: { visible: boolean; children?: unknown }) =>
      visible ? createElement('div', null, children) : null,
    Image: ({ source, onError }: { source: { uri: string }; onError: () => void }) =>
      createElement('img', { src: source.uri, onError }),
    StyleSheet: { create: (value: unknown) => value },
    Linking: { openURL: (url: string) => mockOpenUrl(url) },
  };
  const actual = jest.requireActual<typeof import('react-native')>('react-native');
  return new Proxy(actual, {
    get(target, key) {
      return Object.prototype.hasOwnProperty.call(overrides, key)
        ? overrides[key as keyof typeof overrides] : Reflect.get(target, key);
    },
  });
});
jest.mock('lucide-react-native', () => ({
  Folder: () => null, Mail: () => null, Play: () => null, X: () => null,
}));
jest.mock('react-native-gesture-handler', () => {
  const gesture = {
    activeOffsetX: () => gesture, failOffsetY: () => gesture, runOnJS: () => gesture,
    onUpdate: () => gesture, onEnd: () => gesture, onFinalize: () => gesture,
  };
  return { Gesture: { Pan: () => gesture }, GestureDetector: ({ children }: { children: unknown }) => children };
});
jest.mock('expo-video', () => ({
  VideoView: ({ player }: { player: { uri: string } }) => require('react').createElement('video', { src: player.uri }),
  useVideoPlayer: (uri: string) => ({ uri, play: () => {}, addListener: () => ({ remove: () => {} }) }),
}));
jest.mock('../src/theme', () => ({
  useThemeMode: () => 'dark',
  useThemeTokens: () => ({}),
}));
jest.mock('../src/components/Buttons', () => {
  const button = ({ label, onPress }: { label: string; onPress: () => void }) =>
    require('react').createElement('button', { onClick: onPress }, label);
  return { IconButton: button, SecondaryButton: button, PrimaryButton: button };
});
jest.mock('../src/components/GlassSurface', () => ({
  GlassSurface: ({ children }: { children: unknown }) => require('react').createElement('div', null, children),
}));
jest.mock('../src/components/CapsuleArt', () => ({ CapsuleArt: () => null }));
jest.mock('../src/components/CapsuleAudioPlayer', () => ({
  CapsuleAudioPlayer: ({ uri }: { uri: string }) => require('react').createElement('audio', { src: uri }),
}));

const { MediaPreviewModal } = require('../src/components/conversation/MediaPreviewModal');
const { MessageBubble } = require('../src/components/conversation/MessageBubble');
const { CapsuleUnsealSheet } = require('../src/components/CapsuleUnsealSheet');
const signedUrl = 'https://media.example.test/signed';

test.each(['image', 'video', 'file'])('opens a received %s by requesting a fresh signed URL', async (type) => {
  mockRequest.mockClear().mockImplementation(() => Promise.resolve({ url: signedUrl }));
  mockOpenUrl.mockClear().mockImplementation(() => Promise.resolve());
  const node = document.createElement('div');
  const root = createRoot(node);
  const message = mapApiMessageToChatMessage({
    id: 'received-media', message_type: type, sender_id: 'partner', delivered_at: 1766600000,
  });
  const onClose = () => {};
  try {
    await act(async () => root.render(createElement(MediaPreviewModal, { message, onClose })));
    if (type === 'file') {
      const open = Array.from(node.querySelectorAll('button')).find((button) => button.textContent === '下载文件');
      if (open) await act(async () => open.click());
    }
    expect(mockRequest).toHaveBeenCalledWith(expect.objectContaining({
      method: 'POST', path: '/api/v1/media/presign', body: { message_id: 'received-media' },
    }));
    if (type === 'file') expect(mockOpenUrl).toHaveBeenCalledWith(signedUrl);
    else expect(node.querySelector(type === 'video' ? 'video' : 'img')?.getAttribute('src')).toBe(signedUrl);
  } finally {
    await act(async () => root.unmount());
  }
});

test('refreshes a failed image URL and discards it when the message is recalled', async () => {
  mockRequest.mockReset()
    .mockImplementationOnce(() => Promise.resolve({ url: signedUrl }))
    .mockImplementationOnce(() => Promise.resolve({ url: signedUrl + '?reload=1' }));
  const node = document.createElement('div');
  const root = createRoot(node);
  const message = mapApiMessageToChatMessage({
    id: 'old-photo', message_type: 'image', sender_id: 'partner', delivered_at: 1766600000,
  });
  const onClose = () => {};
  try {
    await act(async () => root.render(createElement(MediaPreviewModal, { message, onClose })));
    const image = node.querySelector('img');
    expect(image?.getAttribute('src')).toBe(signedUrl);
    await act(async () => { image?.dispatchEvent(new dom.window.Event('error')); });
    const retry = Array.from(node.querySelectorAll('button')).find((button) => button.textContent === '重试');
    expect(retry).toBeDefined();
    await act(async () => { retry?.click(); });
    expect(node.querySelector('img')?.getAttribute('src')).toBe(signedUrl + '?reload=1');
    expect(mockRequest).toHaveBeenCalledTimes(2);
    await act(async () => root.render(createElement(MediaPreviewModal, {
      message: { ...message, recalledAt: '2026-12-25T00:01:00Z' }, onClose,
    })));
    expect(node.querySelector('img')).toBeNull();
    expect(mockRequest).toHaveBeenCalledTimes(2);
  } finally {
    await act(async () => root.unmount());
  }
});

test('received voice is playable from the shared chat bubble', async () => {
  mockRequest.mockClear().mockImplementation(() => Promise.resolve({ url: signedUrl }));
  const node = document.createElement('div');
  const root = createRoot(node);
  const message = mapApiMessageToChatMessage({
    id: 'received-voice', message_type: 'voice', sender_id: 'partner', delivered_at: 1766600000,
  });
  try {
    await act(async () => root.render(createElement(MessageBubble, { message, viewerId: 'viewer' })));
    const play = Array.from(node.querySelectorAll('button')).find((button) => button.textContent === '收听原声');
    expect(play).toBeDefined();
    await act(async () => { play?.click(); });
    expect(mockRequest).toHaveBeenCalledWith(expect.objectContaining({ body: { message_id: 'received-voice' } }));
    expect(node.querySelector('audio')?.getAttribute('src')).toBe(signedUrl);
  } finally {
    await act(async () => root.unmount());
  }
});

test('only an opened capsule offers on-demand playback of its original voice', async () => {
  mockRequest.mockClear().mockImplementation(() => Promise.resolve({ url: signedUrl }));
  const node = document.createElement('div');
  const root = createRoot(node);
  const capsule: MaskedCapsuleView = {
    id: 'voice-capsule', direction: 'received', senderLabel: 'TA', emotion: null,
    isSealed: true, isDelivered: true, hasVoice: true, audioDurationSec: 3,
    content: null, audioUrl: null, transcript: null, scheduledDeliverAt: null,
    deliveredAt: '2026-12-25T00:00:00Z', capsuleOpenedAt: null, capsuleArchivedAt: null,
    isWelcomeDemo: false, isLocalSimulated: false,
  };
  const render = async (value: MaskedCapsuleView) => act(async () => root.render(createElement(CapsuleUnsealSheet, {
    visible: true, capsule: value, onClose: () => {}, onUnseal: () => {}, onArchive: () => {},
  })));
  try {
    await render(capsule);
    expect(mockRequest).not.toHaveBeenCalled();
    expect(node.querySelector('audio')).toBeNull();
    await render({ ...capsule, isSealed: false, capsuleOpenedAt: '2026-12-25T00:01:00Z' });
    const play = Array.from(node.querySelectorAll('button')).find((button) => button.textContent === '点击收听封存的原声');
    if (play) await act(async () => play.click());
    expect(mockRequest).toHaveBeenCalledWith(expect.objectContaining({
      path: '/api/v1/media/presign', body: { message_id: 'voice-capsule' },
    }));
    expect(node.querySelector('audio')?.getAttribute('src')).toBe(signedUrl);
  } finally {
    await act(async () => root.unmount());
  }
});
