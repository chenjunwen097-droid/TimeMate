import { describe, expect, test } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  publishStatusCardConfirmed,
  removeStatusCardConfirmed,
  shouldPollStatusCards,
  type StatusCardDraftLike,
} from '../src/state/statusCardSync';
import { createWebSocketRealtimeClient } from '../src/transport/realtimeClient';

const draft: StatusCardDraftLike = { emotion: 'calm', note: '在休息', photoUrl: null };
const previous = { id: 'old', note: '旧卡' };
const optimistic = { id: 'local', note: '在休息' };
const serverCard = { id: 'server', note: '在休息' };

function readApp(rel: string): string {
  return readFileSync(join(__dirname, '..', rel), 'utf8');
}

describe('status card publish honesty', () => {
  test('paired publish failure rolls back optimistic card and keeps draft', async () => {
    const cards: unknown[] = [];
    const drafts: unknown[] = [];
    const outcome = await publishStatusCardConfirmed({
      tier: 'paired',
      draft,
      previousCard: previous,
      createLocalCard: () => optimistic,
      setMyCard: (card) => cards.push(card),
      setDraft: (next) => drafts.push(next),
      postCard: async () => {
        throw new Error('offline');
      },
      mapServerCard: () => serverCard,
    });
    expect(outcome.status).toBe('failed');
    expect(cards).toEqual([optimistic, previous]);
    expect(drafts).toEqual([draft]);
  });

  test('support response withdraws optimistic card and keeps draft', async () => {
    const cards: unknown[] = [];
    const drafts: unknown[] = [];
    const outcome = await publishStatusCardConfirmed({
      tier: 'paired',
      draft,
      previousCard: previous,
      createLocalCard: () => optimistic,
      setMyCard: (card) => cards.push(card),
      setDraft: (next) => drafts.push(next),
      postCard: async () => ({ type: 'support' }),
      mapServerCard: () => serverCard,
    });
    expect(outcome.status).toBe('support');
    expect(cards).toEqual([optimistic, previous]);
    expect(drafts).toEqual([draft]);
  });

  test('photo upload failure does not publish a photoless fake success', async () => {
    let posted = false;
    const outcome = await publishStatusCardConfirmed({
      tier: 'paired',
      draft: { ...draft, photoUrl: 'file:///photo.jpg' },
      previousCard: previous,
      createLocalCard: () => optimistic,
      setMyCard: () => undefined,
      setDraft: () => undefined,
      uploadPhoto: async () => {
        throw new Error('put failed');
      },
      postCard: async () => {
        posted = true;
        return { id: 'server' };
      },
      mapServerCard: () => serverCard,
    });
    expect(outcome.status).toBe('failed');
    expect(posted).toBe(false);
  });

  test('guest publish stays explicitly local', async () => {
    const outcome = await publishStatusCardConfirmed({
      tier: 'guest',
      draft,
      previousCard: null,
      createLocalCard: () => optimistic,
      setMyCard: () => undefined,
      setDraft: () => undefined,
      saveGuestDemo: () => undefined,
    });
    expect(outcome).toEqual({ status: 'local', card: optimistic });
  });

  test('remove failure restores previous card', async () => {
    const cards: unknown[] = [];
    const outcome = await removeStatusCardConfirmed({
      tier: 'paired',
      previousCard: previous,
      setMyCard: (card) => cards.push(card),
      requestRemove: async () => {
        throw new Error('offline');
      },
    });
    expect(outcome.status).toBe('failed');
    expect(cards).toEqual([null, previous]);
  });
});

describe('status card partner visibility fallback', () => {
  test('polls only while paired live channel is not connected', () => {
    expect(shouldPollStatusCards(true, 'disconnected')).toBe(true);
    expect(shouldPollStatusCards(true, 'reconnecting')).toBe(true);
    expect(shouldPollStatusCards(true, 'connected')).toBe(false);
    expect(shouldPollStatusCards(false, 'disconnected')).toBe(false);
  });

  test('home focus and provider foreground refresh status cards', () => {
    const home = readApp('app/(tabs)/index.tsx');
    const provider = readApp('src/providers/StatusCardProvider.tsx');
    expect(home).toContain('useFocusEffect');
    expect(home).toContain('refreshStatusCards');
    expect(provider).toContain("AppState.addEventListener('change'");
    expect(provider).toContain('shouldPollStatusCards');
  });
});

describe('realtime 4403 recovery', () => {
  test('refreshes token once and reconnects instead of stopping silently', async () => {
    const sockets: Array<{
      url: string;
      protocols?: string | string[];
      handlers: Record<string, (event: any) => void>;
      close: () => void;
    }> = [];
    let refreshCalls = 0;
    const client = createWebSocketRealtimeClient({
      baseWsUrl: 'wss://api.example.com/api/v1/messages/live',
      getAccessToken: async () => (sockets.length === 0 ? 'expired' : 'fresh'),
      refreshAccessToken: async (failedToken) => {
        refreshCalls += 1;
        expect(failedToken).toBe('expired');
        return 'fresh';
      },
      createSocket: (url, protocols) => {
        const socket = {
          url,
          protocols,
          handlers: {} as Record<string, (event: any) => void>,
          addEventListener: (type: string, handler: (event: any) => void) => {
            socket.handlers[type] = handler;
          },
          removeEventListener: () => undefined,
          close: () => undefined,
        };
        sockets.push(socket);
        return socket as never;
      },
    });
    client.connect('couple-1', 0);
    await Promise.resolve();
    await Promise.resolve();
    expect(sockets).toHaveLength(1);
    sockets[0].handlers.close({ code: 4403 });
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(refreshCalls).toBe(1);
    expect(sockets).toHaveLength(2);
    expect(sockets[1].protocols).toEqual(['timemate', 'fresh']);
    expect(client.getStatus()).not.toBe('disconnected');
    client.disconnect();
  });
});
