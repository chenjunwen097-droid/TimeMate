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
