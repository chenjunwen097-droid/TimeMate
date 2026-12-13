import { createRemoteDollTransport } from '@/api/dollLight';
import { connectRoomLiveSocket } from '@/api/room';

type Listener = (event: { data?: string }) => void;

class FakeSocket {
  listeners = new Map<string, Listener[]>();
  sent: string[] = [];
  closed = false;
  protocols?: string | string[];
  constructor(
    public url: string,
    protocols?: string | string[],
  ) {
    this.protocols = protocols;
  }
  addEventListener(type: string, listener: Listener) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  emit(type: string, event: { data?: string } = {}) {
    for (const l of this.listeners.get(type) ?? []) l(event);
  }
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    this.emit('close');
  }
}

/**
 * CI 上真实 WebSocket 的一种失败形态：close() 同步再派发 error
 * （error 处理器里调 close 会递归，RangeError: Maximum call stack）。
 * cap 防止红测试真爆栈，断言 close 只被调一次。
 */
class SyncErrorSocket extends FakeSocket {
  closeCalls = 0;
  close() {
    this.closeCalls += 1;
    if (this.closeCalls > 100) return;
    this.emit('error');
    this.emit('close');
  }
}

const me = (state: string) => ({
  state,
  dnd_enabled: false,
  brightness_percent: 68,
  bound: true,
  bound_at: null,
  device_label: null,
  updated_at: null,
  heartbeat_at: null,
});

function makeRequest(stateRef: { state: string; holdWrite?: Promise<unknown> }) {
  return jest.fn(async (path: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET';
    if (path === '/api/v1/couples/me') return { id: 'couple-1' };
    if (path.endsWith('/me') && method === 'GET') return me(stateRef.state);
    if (path.endsWith('/partner'))
      return {
        effective_state: 'out',
        state: 'out',
        bound: true,
        dnd_enabled: false,
        updated_at: null,
        heartbeat_at: null,
      };
    if (path.endsWith('/miss/pending')) return { items: [] };
    if (path.endsWith('/me/state')) {
      if (stateRef.holdWrite) await stateRef.holdWrite;
      stateRef.state = JSON.parse(String(init.body)).state;
      return me(stateRef.state);
    }
    if (path.endsWith('/me/heartbeat')) return me(stateRef.state);
    throw new Error(`unexpected ${path}`);
  });
}

describe('I16 doll write race', () => {
  it('poll refresh with stale server value does not overwrite in-flight optimistic write', async () => {
    const stateRef: { state: string; holdWrite?: Promise<unknown> } = { state: 'home' };
    let release!: () => void;
    stateRef.holdWrite = new Promise((r) => {
      release = () => r(undefined);
    });
    const transport = createRemoteDollTransport({
      request: makeRequest(stateRef) as never,
      accessToken: 'tok',
      userId: 'user-a',
      socketFactory: () => new FakeSocket('ws://x') as never,
      pollIntervalMs: 60_000,
      heartbeatIntervalMs: 60_000,
    });
    const snapshots: string[] = [];
    const unsub = transport.subscribe!((s) => snapshots.push(String(s.myState)));
    await transport.refresh!();
    expect(snapshots.at(-1)).toBe('home');

    const writePromise = transport.setMyPresence('out');
    // optimistic applied, write still in flight; poll sees stale 'home'
    await transport.refresh!();
    expect(snapshots.at(-1)).toBe('out');
    release();
    stateRef.holdWrite = undefined;
    await writePromise;
    expect(snapshots.at(-1)).toBe('out');
    unsub();
  });
});

describe('I13 doll WS heartbeat', () => {
  it('sends ping, closes and reconnects when pong never arrives', async () => {
    jest.useFakeTimers();
    try {
      const sockets: FakeSocket[] = [];
      const stateRef = { state: 'home' };
      const transport = createRemoteDollTransport({
        request: makeRequest(stateRef) as never,
        accessToken: 'tok',
        userId: 'user-a',
        socketFactory: (url: string, protocols?: string | string[]) => {
          const s = new FakeSocket(url, protocols);
          sockets.push(s);
          return s as never;
        },
        pollIntervalMs: 60_000,
        heartbeatIntervalMs: 60_000,
        reconnectDelayMs: 100,
        wsHeartbeatIntervalMs: 1000,
        wsPongTimeoutMs: 500,
      } as never);
      const unsub = transport.subscribe!(() => undefined);
      await jest.advanceTimersByTimeAsync(0);
      await Promise.resolve();
      // refresh resolves couple + connects
      for (let i = 0; i < 10 && sockets.length === 0; i += 1) {
        await jest.advanceTimersByTimeAsync(10);
      }
      expect(sockets.length).toBeGreaterThan(0);
      sockets[0].emit('open');
      await jest.advanceTimersByTimeAsync(1000);
      expect(sockets[0].sent).toContain('ping');
      await jest.advanceTimersByTimeAsync(501);
      expect(sockets[0].closed).toBe(true);
      await jest.advanceTimersByTimeAsync(200);
      expect(sockets.length).toBeGreaterThan(1);
      unsub();
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('I13 room WS', () => {
  it('uses access-token subprotocol, pings, reconnects after pong timeout', async () => {
    jest.useFakeTimers();
    try {
      const sockets: FakeSocket[] = [];
      const disconnect = connectRoomLiveSocket('couple-1', 'tok-1', () => undefined, {
        socketFactory: (url: string, protocols?: string | string[]) => {
          const s = new FakeSocket(url, protocols);
          sockets.push(s);
          return s as never;
        },
        heartbeatIntervalMs: 1000,
        pongTimeoutMs: 500,
        reconnectDelayMs: 100,
      } as never);
      expect(sockets).toHaveLength(1);
      expect(sockets[0].protocols).toEqual(['timemate', 'access-token.tok-1']);
      sockets[0].emit('open');
      await jest.advanceTimersByTimeAsync(1000);
      expect(sockets[0].sent).toContain('ping');
      await jest.advanceTimersByTimeAsync(501);
      expect(sockets[0].closed).toBe(true);
      await jest.advanceTimersByTimeAsync(200);
      expect(sockets.length).toBeGreaterThan(1);
      disconnect();
      const count = sockets.length;
      await jest.advanceTimersByTimeAsync(5000);
      expect(sockets).toHaveLength(count);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('WS error/close 同步重入（CI RangeError 回归）', () => {
  it('doll transport: error 后 close 同步再派发 error 不递归，且仍重连', async () => {
    jest.useFakeTimers();
    try {
      const sockets: SyncErrorSocket[] = [];
      const transport = createRemoteDollTransport({
        request: makeRequest({ state: 'home' }) as never,
        accessToken: 'tok',
        userId: 'user-a',
        socketFactory: (url: string, protocols?: string | string[]) => {
          const s = new SyncErrorSocket(url, protocols);
          sockets.push(s);
          return s as never;
        },
        pollIntervalMs: 60_000,
        heartbeatIntervalMs: 60_000,
        reconnectDelayMs: 100,
      } as never);
      const unsub = transport.subscribe!(() => undefined);
      for (let i = 0; i < 10 && sockets.length === 0; i += 1) {
        await jest.advanceTimersByTimeAsync(10);
      }
      expect(sockets).toHaveLength(1);
      sockets[0].emit('error');
      expect(sockets[0].closeCalls).toBe(1);
      await jest.advanceTimersByTimeAsync(200);
      expect(sockets.length).toBeGreaterThan(1);
      unsub();
    } finally {
      jest.useRealTimers();
    }
  });

  it('room socket: error 后 close 同步再派发 error 不递归，且仍重连', async () => {
    jest.useFakeTimers();
    try {
      const sockets: SyncErrorSocket[] = [];
      const disconnect = connectRoomLiveSocket('couple-1', 'tok-1', () => undefined, {
        socketFactory: (url: string, protocols?: string | string[]) => {
          const s = new SyncErrorSocket(url, protocols);
          sockets.push(s);
          return s as never;
        },
        heartbeatIntervalMs: 60_000,
        reconnectDelayMs: 100,
      } as never);
      expect(sockets).toHaveLength(1);
      sockets[0].emit('error');
      expect(sockets[0].closeCalls).toBe(1);
      await jest.advanceTimersByTimeAsync(200);
      expect(sockets.length).toBeGreaterThan(1);
      disconnect();
    } finally {
      jest.useRealTimers();
    }
  });
});
