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
type InviteEvent = { type: string; payload: Record<string, string> };
let mockReceive: (event: InviteEvent) => void;
const mockSubscribe = (fn: typeof mockReceive) => {
  mockReceive = fn;
  return () => {};
};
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

test('invitation appears only after confirmation and waits for the matching partner acceptance', async () => {
  const root = createRoot(document.createElement('div'));
  let chat!: PartnerChatContextValue;
  let resolveInvite!: (payload: object) => void;
  let result!: Promise<boolean>;
  function Probe() { chat = usePartnerChat(); return null; }
  mockUser = 'test-a';
  mockClient.apiClient.request.mockImplementation(options => (options as { method: string }).method === 'GET'
    ? Promise.resolve([]) : new Promise(resolve => { resolveInvite = resolve; }));
  try {
    await act(async () => root.render(createElement(PartnerChatProvider, null, createElement(Probe))));
    await act(async () => { result = chat.sendBilateralInviteMessage(); });
    expect(chat.messages).toHaveLength(0);
    await act(async () => { resolveInvite({ invitation_id: 'invite-a' }); await result; });
    expect(chat.messages[0]?.id).toBe('local-invite-invite-a');
    const accept = async (userId: string, invitationId: string) => act(async () => {
      mockReceive({ type: 'bilateral.accept', payload: { userId, invitationId } });
    });
    await accept('test-a', 'invite-a');
    await accept('partner', 'another');
    expect(chat.messages[0]?.invitationAccepted).toBeFalsy();
    await accept('partner', 'invite-a');
    expect(chat.messages[0]?.invitationAccepted).toBe(true);
  } finally {
    await act(async () => root.unmount());
    localStorage.clear();
  }
});

test('an explicit partner invitation is actionable without guard consent and survives resync', async () => {
  const root = createRoot(document.createElement('div'));
  let chat!: PartnerChatContextValue;
  function Probe() { chat = usePartnerChat(); return null; }
  mockUser = 'test-a';
  let rows: object[] = [];
  let resultId = 'wrong-id';
  mockClient.apiClient.request.mockImplementation(async options => {
    const { path } = options as { path: string };
    if (path === '/api/v1/bilateral/invitations') return rows;
    if (path === '/api/v1/bilateral/accept') return { invitation_id: resultId, user_id: mockUser };
    return [];
  });
  const emit = async (userId: string) => act(async () => {
    mockReceive({ type: 'bilateral.invite', payload: { userId, invitationId: 'incoming' } });
  });
  try {
    await act(async () => root.render(createElement(PartnerChatProvider, null, createElement(Probe))));
    await emit('test-a');
    await emit('unrelated');
    expect(chat.messages).toHaveLength(0);
    await emit('partner');
    await emit('partner');
    expect(chat.messages).toHaveLength(1);
    expect(chat.messages[0]).toMatchObject({ id: 'local-invite-incoming', senderId: 'partner' });
    await act(async () => { expect(await chat.acceptBilateralInvitation('incoming')).toBe(false); });
    expect(chat.messages[0]?.invitationAccepted).toBeFalsy();
    expect(mockClient.apiClient.request).toHaveBeenCalledWith(expect.objectContaining({
      path: '/api/v1/bilateral/accept', method: 'POST', body: { invitation_id: 'incoming' },
    }));
    resultId = 'incoming';
    await act(async () => { expect(await chat.acceptBilateralInvitation('incoming')).toBe(true); });
    expect(chat.messages[0]?.invitationAccepted).toBe(true);
    const now = Math.floor(Date.now() / 1000);
    const row = { couple_id: 'couple-test-a', sender_id: 'test-a', created_at: now, accepted_at: now };
    rows = [{ ...row, id: 'missing' }, { ...row, id: 'other', couple_id: 'other' },
      { ...row, id: 'expired', created_at: now - 90000, accepted_at: null }];
    await act(async () => mockReceive({ type: 'resync', payload: {} }));
    expect(chat.messages).toHaveLength(2);
    expect(chat.messages).toContainEqual(expect.objectContaining({ id: 'local-invite-missing', invitationAccepted: true }));
  } finally {
    await act(async () => root.unmount());
    localStorage.clear();
  }
});

test('partner acceptance preceding the HTTP send confirmation is not lost', async () => {
  const root = createRoot(document.createElement('div'));
  let chat!: PartnerChatContextValue;
  let resolveInvite!: (payload: object) => void;
  let result!: Promise<boolean>;
  function Probe() { chat = usePartnerChat(); return null; }
  mockUser = 'test-a';
  mockClient.apiClient.request.mockImplementation(options => (options as { method: string }).method === 'GET'
    ? Promise.resolve([]) : new Promise(resolve => { resolveInvite = resolve; }));
  try {
    await act(async () => root.render(createElement(PartnerChatProvider, null, createElement(Probe))));
    await act(async () => { result = chat.sendBilateralInviteMessage(); });
    await act(async () => mockReceive({ type: 'bilateral.accept', payload: { user_id: 'partner', invitation_id: 'early' } }));
    expect(chat.messages).toHaveLength(0);
    await act(async () => { resolveInvite({ invitation_id: 'early' }); await result; });
    expect(chat.messages[0]?.invitationAccepted).toBe(true);
  } finally {
    await act(async () => root.unmount());
    localStorage.clear();
  }
});

test('a previously received invitation stops accepting after the 24-hour server window', async () => {
  const root = createRoot(document.createElement('div'));
  let chat!: PartnerChatContextValue;
  function Probe() { chat = usePartnerChat(); return null; }
  mockUser = 'test-a';
  const now = Date.now();
  const clock = jest.spyOn(Date, 'now').mockReturnValue(now);
  const row = { id: 'aging', couple_id: 'couple-test-a', sender_id: 'partner',
    created_at: Math.floor(now / 1000) - 86340, accepted_at: null };
  mockClient.apiClient.request.mockImplementation(async options =>
    (options as { path: string }).path === '/api/v1/bilateral/invitations' ? [row] : []);
  try {
    await act(async () => root.render(createElement(PartnerChatProvider, null, createElement(Probe))));
    expect(chat.messages[0]?.id).toBe('local-invite-aging');
    expect(chat.messages[0]?.invitationExpired).toBeFalsy();
    clock.mockReturnValue(now + 120000);
    await act(async () => mockReceive({ type: 'resync', payload: {} }));
    expect(chat.messages[0]?.invitationExpired).toBe(true);
    expect(await chat.acceptBilateralInvitation('aging')).toBe(false);
  } finally {
    clock.mockRestore();
    await act(async () => root.unmount());
    localStorage.clear();
  }
});
