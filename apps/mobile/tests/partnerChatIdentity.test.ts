import type { PartnerChatContextValue } from '../src/providers/PartnerChatProvider';

import { afterAll, expect, jest, test } from '@jest/globals';

// Use a local DOM under the Expo preset's Node test environment.
const { JSDOM } = require('jsdom');
const dom = new JSDOM('', { url: 'https://timemate.test' });
const prevWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
Object.defineProperty(globalThis, 'window', { configurable: true, value: dom.window });
Object.assign(globalThis, { document: dom.window.document, localStorage: dom.window.localStorage });
afterAll(() => {
  dom.window.close();
  if (prevWindow) Object.defineProperty(globalThis, 'window', prevWindow);
  Reflect.deleteProperty(globalThis, 'document');
  Reflect.deleteProperty(globalThis, 'localStorage');
});
const { act, createElement }: typeof import('react') = require('react');
const { createRoot }: {
  createRoot: (container: HTMLElement) => {
    render: (node: import('react').ReactNode) => void;
    unmount: () => void;
  };
} = require('react-dom/client');
const { PartnerChatProvider, usePartnerChat } = require('../src/providers/PartnerChatProvider');
const mockClient = { apiClient: { request: jest.fn() } };
const mockSubscribe = () => () => {};
let mockUser = 'test-a';
jest.mock('../src/providers/AuthProvider', () => ({ useAuth: () => ({ user: { id: mockUser } }) }));
jest.mock('../src/providers/CoupleProvider', () => ({
  useCouple: () => ({ couple: { id: 'couple-' + mockUser }, isPaired: true }),
}));
jest.mock('../src/providers/GlobalRealtimeProvider', () => ({
  useGlobalRealtime: () => ({ status: 'connected', subscribe: mockSubscribe }),
}));
jest.mock('../src/auth/authClient', () => ({ getConfiguredAuthClient: () => mockClient }));

test.each(['test-b', 'test-a'])('an old send reply stays out of the timeline after switching to B then %s', async (finalUser) => {
  const root = createRoot(document.createElement('div'));
  let chat!: PartnerChatContextValue;
  let completeSend!: (value: Record<string, unknown>) => void;
  let pending: ReturnType<PartnerChatContextValue['sendTextMessage']> | undefined;
  function Probe() { chat = usePartnerChat(); return null; }
  const render = async () => act(async () => root.render(createElement(PartnerChatProvider, null, createElement(Probe))));
  mockUser = 'test-a';
  mockClient.apiClient.request.mockImplementation((options) => (options as { method: string }).method === 'GET'
    ? Promise.resolve([])
    : new Promise((resolve) => { completeSend = resolve; }));
  try {
    await render();
    await act(async () => { pending = chat.sendTextMessage({ content: 'synthetic old message' }); });
    expect(completeSend).toBeDefined();
    mockUser = 'test-b';
    await render();
    if (finalUser !== mockUser) {
      mockUser = finalUser;
      await render();
    }
    await act(async () => {
      completeSend({id: 'old-message', sender_id: 'test-a', message_type: 'text',
        content: 'synthetic old message', created_at: Math.floor(Date.now() / 1000)});
      await pending;
    });
    expect(chat.messages.map((message) => message.id)).not.toContain('old-message');
  } finally {
    await act(async () => root.unmount());
    localStorage.clear();
  }
});
