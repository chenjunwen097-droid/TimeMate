import type { CapsuleContextValue } from '../src/providers/CapsuleProvider';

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
const { CapsuleProvider, useCapsules } = require('../src/providers/CapsuleProvider');
const request = jest.fn();
const mockClient = { apiClient: { request } };
jest.mock('../src/providers/AuthProvider', () => ({
  useAuth: () => ({ user: { id: 'audit-user' }, tier: 'paired' }),
}));
jest.mock('../src/auth/authClient', () => ({
  getConfiguredAuthClient: () => mockClient,
}));

test.each([
  ['pending', 'unknown', ['pending-capsule']],
  ['cancelled', 'cancelled', []],
  ['delivered', 'delivered', ['pending-capsule']],
])('lost recall reply reconciles the server status %s', async (status, expectedResult, remaining) => {
  const root = createRoot(document.createElement('div'));
  let capsules!: CapsuleContextValue;
  function Probe() { capsules = useCapsules(); return null; }
  request.mockImplementation((options) => {
    const { path } = options as { path: string };
    if (path.endsWith('/recall')) return Promise.reject(new Error('mock timeout'));
    if (path.endsWith('/cancel-status')) return Promise.resolve({ status });
    return Promise.resolve(path.endsWith('/pending') ? [{
      id: 'pending-capsule', sender_id: 'audit-user',
      scheduled_deliver_at: Math.floor(Date.now() / 1000) + 3600,
    }] : []);
  });
  try {
    await act(async () => root.render(createElement(CapsuleProvider, null, createElement(Probe))));
    expect(capsules.capsules.map((capsule) => capsule.id)).toEqual(['pending-capsule']);
    let result;
    await act(async () => { result = await capsules.cancelScheduledCapsule('pending-capsule'); });
    expect(capsules.capsules.map((capsule) => capsule.id)).toEqual(remaining);
    expect(result).toBe(expectedResult);
  } finally {
    await act(async () => root.unmount());
  }
});

test.each([
  ['open', 'unsealCapsule', 'capsuleOpenedAt'],
  ['archive', 'archiveCapsule', 'capsuleArchivedAt'],
] as const)('rejected %s keeps the capsule in its original state', async (action, update, field) => {
  const root = createRoot(document.createElement('div'));
  let capsules!: CapsuleContextValue;
  function Probe() { capsules = useCapsules(); return null; }
  const timestamp = Math.floor(Date.now() / 1000);
  request.mockImplementation((options) => {
    const { path } = options as { path: string };
    if (path.endsWith('/' + action)) return Promise.reject(new Error('mock request failure'));
    return Promise.resolve(path.includes('/messages?') ? [{
      id: 'received-capsule', sender_id: 'partner', message_type: 'capsule',
      delivered_at: timestamp, created_at: timestamp,
      capsule_opened_at: action === 'archive' ? timestamp : null,
    }] : []);
  });
  try {
    await act(async () => root.render(createElement(CapsuleProvider, null, createElement(Probe))));
    expect(capsules.capsules[0][field]).toBeNull();
    await act(async () => { expect(await capsules[update]('received-capsule')).toBe('unconfirmed'); });
    expect(capsules.capsules[0][field]).toBeNull();
  } finally {
    await act(async () => root.unmount());
  }
});

test.each([
  ['open', false, 'unsealCapsule', 'capsuleOpenedAt'],
  ['archive', false, 'archiveCapsule', 'capsuleArchivedAt'],
  ['open', true, 'unsealCapsule', 'capsuleOpenedAt'],
  ['archive', true, 'archiveCapsule', 'capsuleArchivedAt'],
] as const)('%s displays the committed state (response lost: %s)', async (action, lost, update, field) => {
  const root = createRoot(document.createElement('div'));
  let capsules!: CapsuleContextValue;
  function Probe() { capsules = useCapsules(); return null; }
  const timestamp = Math.floor(Date.now() / 1000);
  let complete!: () => void;
  let committed = false;
  const row = () => ({
    id: 'received-capsule', sender_id: 'partner', message_type: 'capsule',
    delivered_at: timestamp, created_at: timestamp,
    capsule_opened_at: committed || action === 'archive' ? timestamp : null,
    archived: committed && action === 'archive',
    content: committed ? 'confirmed letter' : null,
  });
  request.mockClear();
  request.mockImplementation((options) => {
    const { path } = options as { path: string };
    if (path.endsWith('/' + action)) return new Promise((resolve, reject) => {
      complete = () => {
        committed = true;
        if (lost) reject(new Error('response lost after commit'));
        else resolve(action === 'open' ? row() : { id: 'received-capsule', updated: true });
      };
    });
    return Promise.resolve(path.includes('/messages?') ? [row()] : []);
  });
  try {
    await act(async () => root.render(createElement(CapsuleProvider, null, createElement(Probe))));
    let result!: Promise<unknown>;
    await act(async () => { result = capsules[update]('received-capsule'); });
    expect(capsules.capsules[0][field]).toBeNull();
    await act(async () => { expect(await capsules[update]('received-capsule')).toBe('ignored'); });
    expect(request.mock.calls.filter(([options]) =>
      (options as { path: string }).path.endsWith('/' + action))).toHaveLength(1);
    await act(async () => {
      complete();
      expect(await result).toBe('confirmed');
    });
    expect(capsules.capsules[0][field]).not.toBeNull();
    if (action === 'open') expect(capsules.capsules[0].content).toBe('confirmed letter');
  } finally {
    await act(async () => root.unmount());
  }
});
