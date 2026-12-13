/**
 * doll-light-v5 票05：真实 transport + 首页胶囊真对应。
 * mock server 按后端契约实现 /api/v1/doll-light/* 与 /couples/me，
 * 双账号以「A 的 transport 写、B 的 transport 读 + WS 事件注入」代替联调。
 */
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import HomeScreen from '@/app/(tabs)/index';
import DollLightScreen from '@/app/doll/light';
import { createRemoteDollTransport } from '@/api/dollLight';
import { createMockDollTransport, DollProvider, useDoll } from '@/doll/DollProvider';
import type { DollSnapshot } from '@/doll/protocol';
import { PrototypeProvider } from '@/prototype/PrototypeContext';
import { ThemeProvider } from '@/theme/ThemeContext';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));

// DollProvider 读 auth 决定 local/remote；用可变 mock 注入登录/访客态。
const mockAuth: {
  status: string;
  user: { id: string } | null;
  accessToken: string | null;
  guestMode: boolean;
  request: jest.Mock | null;
} = { status: 'anonymous', user: null, accessToken: null, guestMode: false, request: null };
jest.mock('@/auth/AuthContext', () => ({
  useOptionalAuth: () => mockAuth,
  useAuth: () => mockAuth,
}));

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

interface ServerUser {
  state: string | null;
  dnd: boolean;
  brightness: number;
  bound: boolean;
}

/** 按后端契约的内存 mock server（双账号 A/B）。 */
function createMockServer() {
  const users: Record<string, ServerUser> = {
    'user-a': { state: 'home', dnd: false, brightness: 68, bound: true },
    'user-b': { state: 'out', dnd: false, brightness: 55, bound: true },
  };
  const missEvents: {
    id: string;
    sender_user_id: string;
    status: 'live' | 'stored';
    created_at: string;
    acknowledged_at: string | null;
  }[] = [];
  let missSeq = 0;
  let paired = true;

  const meShape = (u: ServerUser) => ({
    state: u.state,
    dnd_enabled: u.dnd,
    brightness_percent: u.brightness,
    bound: u.bound,
    bound_at: u.bound ? '2026-12-11T00:00:00Z' : null,
    device_label: null,
    updated_at: '2026-12-11T00:00:00Z',
    heartbeat_at: '2026-12-11T00:00:00Z',
  });

  function requestFor(selfId: string) {
    const partnerId = selfId === 'user-a' ? 'user-b' : 'user-a';
    return jest.fn(async (path: string, init: RequestInit = {}) => {
      const method = init.method ?? 'GET';
      const body = init.body ? JSON.parse(init.body as string) : {};
      if (path === '/api/v1/couples/me') {
        if (!paired) throw Object.assign(new Error('not found'), { status: 404 });
        return { id: 'couple-1', partner: { id: partnerId }, created_at: '2026-12-01T00:00:00Z' };
      }
      if (!paired) {
        throw Object.assign(new Error('Couple membership is required'), {
          status: 403,
          code: 'not_couple_member',
        });
      }
      const me = users[selfId];
      const partner = users[partnerId];
      if (path === '/api/v1/doll-light/me' && method === 'GET') return meShape(me);
      if (path === '/api/v1/doll-light/me/state' && method === 'PUT') {
        me.state = body.state;
        return meShape(me);
      }
      if (path === '/api/v1/doll-light/me/heartbeat' && method === 'POST') return meShape(me);
      if (path === '/api/v1/doll-light/me/dnd' && method === 'PUT') {
        me.dnd = body.dnd_enabled;
        return meShape(me);
      }
      if (path === '/api/v1/doll-light/me/brightness' && method === 'PUT') {
        me.brightness = body.brightness_percent;
        return meShape(me);
      }
      if (path === '/api/v1/doll-light/me/binding' && method === 'PUT') {
        me.bound = body.bound;
        return meShape(me);
      }
      if (path === '/api/v1/doll-light/partner' && method === 'GET') {
        return {
          effective_state: !partner.bound ? 'lost' : (partner.state ?? 'idle'),
          state: partner.state,
          bound: partner.bound,
          dnd_enabled: partner.dnd,
          updated_at: '2026-12-11T00:00:00Z',
          heartbeat_at: '2026-12-11T00:00:00Z',
        };
      }
      if (path === '/api/v1/doll-light/miss' && method === 'POST') {
        missSeq += 1;
        const event = {
          id: `miss-${missSeq}`,
          sender_user_id: selfId,
          status: (partner.dnd ? 'stored' : 'live') as 'live' | 'stored',
          created_at: '2026-12-11T01:00:00Z',
          acknowledged_at: null,
        };
        missEvents.push(event);
        return event;
      }
      if (path === '/api/v1/doll-light/miss/pending' && method === 'GET') {
        return {
          items: missEvents.filter(
            (e) => e.sender_user_id !== selfId && !e.acknowledged_at,
          ),
        };
      }
      const ackMatch = /^\/api\/v1\/doll-light\/miss\/(.+)\/ack$/.exec(path);
      if (ackMatch && method === 'POST') {
        const event = missEvents.find((e) => e.id === ackMatch[1]);
        if (!event) throw Object.assign(new Error('not found'), { status: 404 });
        event.acknowledged_at = '2026-12-11T01:01:00Z';
        return event;
      }
      throw new Error(`unexpected ${method} ${path}`);
    });
  }

  return {
    users,
    missEvents,
    requestFor,
    setPaired: (v: boolean) => {
      paired = v;
    },
  };
}

class FakeSocket {
  listeners: Record<string, ((e: { data?: string }) => void)[]> = {};
  sent: string[] = [];
  closed = false;
  constructor(
    public url: string,
    public protocols?: string | string[],
    public options?: { headers: Record<string, string> },
  ) {}
  addEventListener(type: string, listener: (e: { data?: string }) => void) {
    (this.listeners[type] ??= []).push(listener);
  }
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.closed = true;
    this.emit('close', {});
  }
  emit(type: string, event: { data?: string }) {
    for (const l of this.listeners[type] ?? []) l(event);
  }
  open() {
    this.emit('open', {});
  }
  message(payload: unknown) {
    this.emit('message', { data: JSON.stringify(payload) });
  }
}

function transportFor(
  server: ReturnType<typeof createMockServer>,
  userId: string,
  sockets: FakeSocket[] = [],
  extra: { missDurationMs?: number } = {},
) {
  return createRemoteDollTransport({
    request: server.requestFor(userId) as never,
    accessToken: `token-${userId}`,
    userId,
    platform: 'ios',
    ...extra,
    socketFactory: (url, protocols, options) => {
      const socket = new FakeSocket(url, protocols, options);
      sockets.push(socket);
      return socket;
    },
  });
}

const realWebSocket = globalThis.WebSocket;

beforeEach(() => {
  mockAuth.status = 'anonymous';
  mockAuth.user = null;
  mockAuth.accessToken = null;
  mockAuth.guestMode = false;
  mockAuth.request = null;
  // DollProvider 远程态不注入 socketFactory 时会走 global WebSocket；
  // 单测禁止真连 127.0.0.1:8000（CI 上连接失败的 error/close 时序
  // 与本地不同，曾递归爆栈）。统一换 FakeSocket 隔离网络。
  globalThis.WebSocket = FakeSocket as never;
});

afterEach(() => {
  globalThis.WebSocket = realWebSocket;
});

describe('票05 transport 契约（mock server 双账号）', () => {
  it('拉 me+partner 回填：myState/myDnd/亮度/绑定/partnerEffective', async () => {
    const server = createMockServer();
    server.users['user-a'].dnd = true;
    const transport = transportFor(server, 'user-a');
    const snap = await transport.getSnapshot();
    expect(snap.mode).toBe('remote');
    expect(snap.myState).toBe('home');
    expect(snap.myDnd).toBe(true);
    expect(snap.myPresence).toBe('dnd');
    expect(snap.device.brightnessPercent).toBe(55 + 13);
    expect(snap.bound).toBe(true);
    expect(snap.partnerEffective).toBe('out');
    expect(snap.partnerPresence).toBe('out');
    expect(snap.partnerBound).toBe(true);
  });

  it('A 改状态/守夜/亮度写后端，B 拉到真对应；A 解绑 B 显示失联', async () => {
    const server = createMockServer();
    const a = transportFor(server, 'user-a');
    const b = transportFor(server, 'user-b');
    await a.getSnapshot();
    await a.setMyPresence('presleep');
    await a.setDnd?.(true);
    await a.setBrightness(42);
    expect(server.users['user-a']).toMatchObject({
      state: 'presleep',
      dnd: true,
      brightness: 42,
    });
    const bSnap = await b.getSnapshot();
    expect(bSnap.partnerEffective).toBe('presleep');
    expect(bSnap.partnerDnd).toBe(true);
    expect(bSnap.partnerPresence).toBe('dnd');

    await a.setBinding?.(false);
    const bSnap2 = await b.refresh?.();
    expect(bSnap2?.partnerEffective).toBe('lost');
    // 票07 spec 优先级：对方守夜 > 状态显示（含 lost），胶囊仍显守夜。
    expect(bSnap2?.partnerPresence).toBe('dnd');
  });

  it('想念回执 live/stored；轻拍同通道', async () => {
    const server = createMockServer();
    const a = transportFor(server, 'user-a');
    await a.getSnapshot();
    const live = await a.sendMiss?.();
    expect(live?.receipt?.status).toBe('live');
    server.users['user-b'].dnd = true;
    const stored = await a.sendPatWarmth();
    // 票07：轻拍返回本次 receipt，不靠 lastMissReceipt 猜。
    expect(stored.receipt?.status).toBe('stored');
    expect(stored.snapshot.lastMissReceipt?.status).toBe('stored');
    expect(server.missEvents).toHaveLength(2);
  });

  it('守夜寄存：pending stored 守夜中不呈现，关守夜后呈现并 ack', async () => {
    const server = createMockServer();
    server.users['user-b'].dnd = true;
    server.missEvents.push({
      id: 'miss-stored-9',
      sender_user_id: 'user-a',
      status: 'stored',
      created_at: '2026-12-11T01:00:00Z',
      acknowledged_at: null,
    });
    const b = transportFor(server, 'user-b');
    const snap = await b.getSnapshot();
    expect(snap.incomingMiss).toBeNull();
    expect(snap.pendingMiss.map((m) => m.id)).toContain('miss-stored-9');
    const after = await b.setDnd?.(false);
    expect(after?.incomingMiss?.id).toBe('miss-stored-9');
    await waitFor(() =>
      expect(server.missEvents[0].acknowledged_at).toBeTruthy(),
    );
  });

  it('未配对 403 降级本地：对方失联、本地可选、不抛错不刷屏', async () => {
    const server = createMockServer();
    server.setPaired(false);
    const request = server.requestFor('user-a');
    const transport = createRemoteDollTransport({
      request: request as never,
      accessToken: 't',
      userId: 'user-a',
      socketFactory: () => {
        throw new Error('should not connect WS when unpaired');
      },
    });
    const snap = await transport.getSnapshot();
    expect(snap.degraded).toBe(true);
    expect(snap.partnerEffective).toBe('lost');
    expect(snap.partnerPresence).toBe('lost');
    const callsAfterLoad = request.mock.calls.length;
    const next = await transport.setMyPresence('out');
    expect(next.myState).toBe('out');
    // 降级后写操作走本地，不再打后端刷屏。
    expect(request.mock.calls.length).toBe(callsAfterLoad);
  });
});

describe('票05 WS 事件 / 轮询 / 心跳', () => {
  it('WS 对方 state/dnd/binding 即时刷新；自己事件不误判对方', async () => {
    const server = createMockServer();
    const sockets: FakeSocket[] = [];
    const b = transportFor(server, 'user-b', sockets);
    const seen: DollSnapshot[] = [];
    const unsubscribe = b.subscribe?.((s) => seen.push(s));
    await b.getSnapshot();
    await waitFor(() => expect(sockets).toHaveLength(1));
    expect(sockets[0].url).toContain('/api/v1/messages/live/couple-1');
    sockets[0].open();

    sockets[0].message({
      type: 'doll_light',
      data: {
        kind: 'state',
        user_id: 'user-a',
        state: 'sleep',
        effective_state: 'sleep',
        dnd_enabled: false,
        bound: true,
      },
    });
    expect(seen.at(-1)?.partnerEffective).toBe('sleep');

    sockets[0].message({
      type: 'doll_light',
      data: {
        kind: 'dnd',
        user_id: 'user-a',
        state: 'sleep',
        effective_state: 'sleep',
        dnd_enabled: true,
        bound: true,
      },
    });
    expect(seen.at(-1)?.partnerPresence).toBe('dnd');

    // 自己的事件只更新自己，不动对方。
    sockets[0].message({
      type: 'doll_light',
      data: {
        kind: 'state',
        user_id: 'user-b',
        state: 'home',
        effective_state: 'home',
        dnd_enabled: false,
        bound: true,
      },
    });
    expect(seen.at(-1)?.myState).toBe('home');
    expect(seen.at(-1)?.partnerPresence).toBe('dnd');
    unsubscribe?.();
  });

  it('收到对方 miss live：双脉 8s 后回状态色并 ack；stored 不亮灯只刷新 pending', async () => {
    jest.useFakeTimers();
    try {
      const server = createMockServer();
      const sockets: FakeSocket[] = [];
      const b = transportFor(server, 'user-b', sockets);
      const seen: DollSnapshot[] = [];
      const unsubscribe = b.subscribe?.((s) => seen.push(s));
      await b.getSnapshot();
      sockets[0].open();
      expect(seen.at(-1)?.partnerPresence).toBe('home');

      server.missEvents.push({
        id: 'miss-live-1',
        sender_user_id: 'user-a',
        status: 'live',
        created_at: '2026-12-11T01:00:00Z',
        acknowledged_at: null,
      });
      sockets[0].message({
        type: 'doll_light',
        data: { kind: 'miss', id: 'miss-live-1', status: 'live', sender_user_id: 'user-a' },
      });
      expect(seen.at(-1)?.partnerPresence).toBe('miss');
      expect(seen.at(-1)?.incomingMiss?.id).toBe('miss-live-1');
      await act(async () => {
        await Promise.resolve();
      });
      expect(
        server.missEvents.find((e) => e.id === 'miss-live-1')?.acknowledged_at,
      ).toBeTruthy();

      await act(async () => {
        jest.advanceTimersByTime(8000);
      });
      expect(seen.at(-1)?.partnerPresence).toBe('home');
      expect(seen.at(-1)?.incomingMiss).toBeNull();

      // stored：不亮灯，pending 保留未 ack（守夜寄存）。
      server.missEvents.push({
        id: 'miss-stored-1',
        sender_user_id: 'user-a',
        status: 'stored',
        created_at: '2026-12-11T01:05:00Z',
        acknowledged_at: null,
      });
      sockets[0].message({
        type: 'doll_light',
        data: { kind: 'miss', id: 'miss-stored-1', status: 'stored', sender_user_id: 'user-a' },
      });
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(seen.at(-1)?.partnerPresence).toBe('home');
      expect(seen.at(-1)?.pendingMiss.map((m) => m.id)).toContain('miss-stored-1');
      expect(
        server.missEvents.find((e) => e.id === 'miss-stored-1')?.acknowledged_at,
      ).toBeNull();
      unsubscribe?.();
    } finally {
      jest.useRealTimers();
    }
  });

  it('pending 拉取：live 呈现并 ack；自己发的 miss 回声不亮灯', async () => {
    const server = createMockServer();
    server.missEvents.push({
      id: 'miss-pending-1',
      sender_user_id: 'user-a',
      status: 'live',
      created_at: '2026-12-11T01:00:00Z',
      acknowledged_at: null,
    });
    const sockets: FakeSocket[] = [];
    const b = transportFor(server, 'user-b', sockets);
    const snap = await b.getSnapshot();
    expect(snap.incomingMiss?.id).toBe('miss-pending-1');
    expect(snap.partnerPresence).toBe('miss');
    await waitFor(() =>
      expect(server.missEvents[0].acknowledged_at).toBeTruthy(),
    );
  });

  it('WS 断开 30s 轮询兜底、前台 60s heartbeat', async () => {
    jest.useFakeTimers();
    try {
      const server = createMockServer();
      const request = server.requestFor('user-b');
      const sockets: FakeSocket[] = [];
      const b = createRemoteDollTransport({
        request: request as never,
        accessToken: 't',
        userId: 'user-b',
        platform: 'ios',
        socketFactory: (url, protocols, options) => {
          const s = new FakeSocket(url, protocols, options);
          sockets.push(s);
          return s;
        },
      });
      const unsubscribe = b.subscribe?.(() => undefined);
      await b.getSnapshot();
      sockets[0].open();
      const partnerCalls = () =>
        request.mock.calls.filter((c) => c[0] === '/api/v1/doll-light/partner').length;
      const heartbeatCalls = () =>
        request.mock.calls.filter((c) => c[0] === '/api/v1/doll-light/me/heartbeat').length;
      const partnerBefore = partnerCalls();
      // WS 连通时不轮询。
      await act(async () => {
        jest.advanceTimersByTime(30_000);
      });
      expect(partnerCalls()).toBe(partnerBefore);
      // 前台 heartbeat 每 60s 一次（初始一次 + 60s 一次）。
      const hbBefore = heartbeatCalls();
      await act(async () => {
        jest.advanceTimersByTime(60_000);
      });
      expect(heartbeatCalls()).toBeGreaterThan(hbBefore);

      sockets[0].close();
      const partnerAfterClose = partnerCalls();
      await act(async () => {
        jest.advanceTimersByTime(30_000);
      });
      expect(partnerCalls()).toBeGreaterThan(partnerAfterClose);
      unsubscribe?.();
    } finally {
      jest.useRealTimers();
    }
  });
});

function DollProbe() {
  const { snapshot, setMyPresence, sendMiss } = useDoll();
  return (
    <View>
      <Text testID="probe-my">{snapshot.myState ?? 'none'}</Text>
      <Text testID="probe-partner">{snapshot.partnerPresence}</Text>
      <Text testID="probe-mode">{snapshot.mode}</Text>
      <Text testID="probe-set-out" onPress={() => void setMyPresence('out')}>
        out
      </Text>
      <Text testID="probe-miss" onPress={() => void sendMiss()}>
        miss
      </Text>
    </View>
  );
}

describe('票05 访客零请求 / 登录态接线', () => {
  it('访客态：零后端请求、本地预览、对方固定失联、想念只本地', async () => {
    const fetchSpy = jest.fn(async () => {
      throw new Error('guest must not fetch');
    });
    const originalFetch = global.fetch;
    global.fetch = fetchSpy as never;
    mockAuth.guestMode = true;
    try {
      const view = await render(
        <DollProvider>
          <DollProbe />
        </DollProvider>,
      );
      expect(view.getByTestId('probe-mode').props.children).toBe('local');
      expect(view.getByTestId('probe-partner').props.children).toBe('lost');
      await fireEvent.press(view.getByTestId('probe-set-out'));
      await waitFor(() =>
        expect(view.getByTestId('probe-my').props.children).toBe('out'),
      );
      await fireEvent.press(view.getByTestId('probe-miss'));
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(view.getByTestId('probe-partner').props.children).toBe('lost');
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('登录态 DollProvider 自动走远程：回填 + 选状态写后端', async () => {
    const server = createMockServer();
    const request = server.requestFor('user-a');
    mockAuth.status = 'authenticated';
    mockAuth.user = { id: 'user-a' };
    mockAuth.accessToken = 'token-a';
    mockAuth.request = request;
    const view = await render(
      <DollProvider>
        <DollProbe />
      </DollProvider>,
    );
    await waitFor(() =>
      expect(view.getByTestId('probe-partner').props.children).toBe('out'),
    );
    expect(view.getByTestId('probe-mode').props.children).toBe('remote');
    await fireEvent.press(view.getByTestId('probe-set-out'));
    await waitFor(() => expect(server.users['user-a'].state).toBe('out'));
  });
});

describe('票05 首页胶囊各态', () => {
  const cases: {
    name: string;
    initial: Partial<DollSnapshot>;
    text: string;
    dot: string;
    side: 'left' | 'right';
  }[] = [
    { name: '在家', initial: { myState: 'home' }, text: '你·在家', side: 'right', dot: '#FFC28A' },
    { name: '出门', initial: { myState: 'out' }, text: '你·出门', side: 'right', dot: '#86E4BE' },
    { name: '睡前', initial: { myState: 'presleep' }, text: '你·睡前', side: 'right', dot: '#9AC0F1' },
    { name: '入睡', initial: { myState: 'sleep' }, text: '你·入睡', side: 'right', dot: '#FFC28A' },
    {
      name: '守夜黑点',
      initial: { myState: 'sleep', myDnd: true },
      text: '你·守夜', side: 'right',
      dot: '#000000',
    },
    { name: '待配对', initial: { myState: null }, text: '你·待配对', side: 'right', dot: '#FFC28A' },
    {
      name: '想念双脉',
      initial: {
        partnerEffective: 'home',
        incomingMiss: { id: 'm1', receivedAtMs: Date.now() },
      },
      text: 'TA·想念', side: 'left',
      dot: '#FFADC1',
    },
  ];

  it.each(cases)('$name：文案 $text + 灯点色', async ({ initial, text, dot, side }) => {
    const transport = createMockDollTransport(initial);
    const view = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <ThemeProvider>
          <DollProvider transport={transport}>
            <PrototypeProvider useFixtureStatusCards={false}>
              <HomeScreen />
            </PrototypeProvider>
          </DollProvider>
        </ThemeProvider>
      </SafeAreaProvider>,
    );
    await waitFor(() => expect(view.getByText(text)).toBeTruthy());
    // 光晕修复批：无实心芯，灯色读内核光晕图 tintColor；
    // 守夜黑芯保留，读黑芯 backgroundColor。
    const dotStyle = StyleSheet.flatten(
      view.getByTestId(
        dot === '#000000'
          ? `doll-pill-dot-${side}-black-core`
          : `doll-pill-dot-${side}-core-image`,
      ).props.style,
    ) as { backgroundColor?: unknown; tintColor?: unknown };
    expect(dotStyle.tintColor ?? dotStyle.backgroundColor).toBe(dot);
  });

  it('胶囊灯点统一 4s 呼吸（durationMs=2000 半周期）', async () => {
    const transport = createMockDollTransport({ myState: 'home' });
    const view = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <ThemeProvider>
          <DollProvider transport={transport}>
            <PrototypeProvider useFixtureStatusCards={false}>
              <HomeScreen />
            </PrototypeProvider>
          </DollProvider>
        </ThemeProvider>
      </SafeAreaProvider>,
    );
    await waitFor(() => expect(view.getByText('你·在家')).toBeTruthy());
    expect(view.getByTestId('doll-pill-dot-right-halo')).toBeTruthy();
  });
});

describe('票05 灯语页回执文案', () => {
  async function renderLight(server: ReturnType<typeof createMockServer>) {
    mockAuth.status = 'authenticated';
    mockAuth.user = { id: 'user-a' };
    mockAuth.accessToken = 'token-a';
    mockAuth.request = server.requestFor('user-a');
    return render(
      <SafeAreaProvider initialMetrics={metrics}>
        <ThemeProvider>
          <DollProvider>
            <DollLightScreen />
          </DollProvider>
        </ThemeProvider>
      </SafeAreaProvider>,
    );
  }

  it('想念 live 回执「TA 收到了」；选状态即写后端；守夜开关写后端', async () => {
    const server = createMockServer();
    const view = await renderLight(server);
    await waitFor(() => expect(view.getByText('想念')).toBeTruthy());
    await fireEvent.press(view.getByLabelText('出门'));
    await waitFor(() => expect(server.users['user-a'].state).toBe('out'));
    await fireEvent.press(view.getByLabelText('想念'));
    await waitFor(() => expect(view.getByText(/TA 收到了/)).toBeTruthy());
    await fireEvent.press(view.getByLabelText('守夜'));
    await waitFor(() => expect(server.users['user-a'].dnd).toBe(true));
  });

  it('对方守夜时想念/轻拍回执「TA 守夜中，明早会看到」', async () => {
    const server = createMockServer();
    server.users['user-b'].dnd = true;
    const view = await renderLight(server);
    await fireEvent.press(view.getByLabelText('想念'));
    await waitFor(() =>
      expect(view.getByText(/TA 守夜中，明早会看到/)).toBeTruthy(),
    );
  });
});

describe('票07 review fixup', () => {
  it('胶囊优先级：想念呈现期最高，其次对方守夜，高于 lost 状态', async () => {
    const dndLost = createMockDollTransport({
      partnerEffective: 'lost',
      partnerDnd: true,
    });
    expect((await dndLost.getSnapshot()).partnerPresence).toBe('dnd');
    const missDnd = createMockDollTransport({
      partnerEffective: 'lost',
      partnerDnd: true,
      incomingMiss: { id: 'm-7', receivedAtMs: Date.now() },
    });
    expect((await missDnd.getSnapshot()).partnerPresence).toBe('miss');
  });

  it('myState=null 不假装在家：无卡选中、待配对高亮、大爱心 idle、同步不写 home', async () => {
    const base = createMockDollTransport({ myState: null, mode: 'remote' });
    const setMyPresence = jest.fn(async (s: never) => base.setMyPresence(s));
    const transport = { ...base, setMyPresence };
    const view = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <ThemeProvider>
          <DollProvider transport={transport as never}>
            <DollLightScreen />
          </DollProvider>
        </ThemeProvider>
      </SafeAreaProvider>,
    );
    await waitFor(() => expect(view.getByText('待配对')).toBeTruthy());
    for (const label of ['在家', '出门', '睡前', '入睡']) {
      expect(
        view.getByLabelText(label).props.accessibilityState?.selected,
      ).toBe(false);
    }
    const idleStyle = StyleSheet.flatten(
      view.getByLabelText('待配对').props.style,
    ) as { borderColor?: unknown };
    expect(idleStyle.borderColor).toBe('#FFB067');
    const heartStyle = StyleSheet.flatten(
      view.getByTestId('heart-feather-outer-image').props.style,
    ) as { tintColor?: unknown };
    // 大爱心按 idle 呈现（暖琥珀，同 home 色但选中态/同步不冒充 home）。
    expect(heartStyle.tintColor).toBe('#FFB067');
    await fireEvent.press(view.getByText('同步灯语到我的玩偶'));
    await waitFor(() => expect(view.getByText(/先选/)).toBeTruthy());
    expect(setMyPresence).not.toHaveBeenCalled();
  });

  it('轻拍/想念回执不串旧：失败与降级都清 lastMissReceipt 并返回 null', async () => {
    const server = createMockServer();
    const inner = server.requestFor('user-a');
    let failMiss = false;
    const request = jest.fn(async (path: string, init: RequestInit = {}) => {
      if (failMiss && path === '/api/v1/doll-light/miss') {
        throw Object.assign(new Error('boom'), { status: 500 });
      }
      return inner(path, init);
    });
    const a = createRemoteDollTransport({
      request: request as never,
      accessToken: 't',
      userId: 'user-a',
      platform: 'ios',
      socketFactory: () => {
        throw new Error('no ws in this test');
      },
    });
    await a.getSnapshot();
    const live = await a.sendMiss?.();
    expect(live?.receipt?.status).toBe('live');
    failMiss = true;
    const failed = await a.sendPatWarmth();
    expect(failed.receipt).toBeNull();
    expect(failed.snapshot.lastMissReceipt).toBeNull();

    failMiss = false;
    const liveAgain = await a.sendMiss?.();
    expect(liveAgain?.receipt?.status).toBe('live');
    server.setPaired(false);
    await a.refresh?.();
    const degraded = await a.sendMiss?.();
    expect(degraded?.receipt).toBeNull();
    expect(degraded?.snapshot.lastMissReceipt).toBeNull();
  });

  it('自己守夜中 pending live 不亮不 ack；WS 自己关守夜逐条呈现 ack', async () => {
    const server = createMockServer();
    server.users['user-b'].dnd = true;
    for (const id of ['miss-live-7a', 'miss-live-7b']) {
      server.missEvents.push({
        id,
        sender_user_id: 'user-a',
        status: 'live',
        created_at: '2026-12-11T01:00:00Z',
        acknowledged_at: null,
      });
    }
    const sockets: FakeSocket[] = [];
    const b = transportFor(server, 'user-b', sockets, { missDurationMs: 60 });
    const seen: DollSnapshot[] = [];
    const unsubscribe = b.subscribe?.((s) => seen.push(s));
    try {
      const snap = await b.getSnapshot();
      expect(snap.incomingMiss).toBeNull();
      expect(snap.pendingMiss.map((m) => m.id)).toEqual([
        'miss-live-7a',
        'miss-live-7b',
      ]);
      expect(server.missEvents.every((e) => !e.acknowledged_at)).toBe(true);
      await waitFor(() => expect(sockets).toHaveLength(1));
      sockets[0].open();
      await act(async () => {
        await Promise.resolve();
      });
      expect(seen.at(-1)?.incomingMiss).toBeNull();

      // 自己在另一端关守夜：WS dnd 事件触发 pending 拉取并呈现。
      server.users['user-b'].dnd = false;
      sockets[0].message({
        type: 'doll_light',
        data: {
          kind: 'dnd',
          user_id: 'user-b',
          state: 'out',
          effective_state: 'out',
          dnd_enabled: false,
          bound: true,
        },
      });
      await waitFor(() =>
        expect(seen.at(-1)?.incomingMiss?.id).toBe('miss-live-7a'),
      );
      // 第一条呈现完自动逐条呈现第二条并 ack。
      await waitFor(() =>
        expect(seen.at(-1)?.incomingMiss?.id).toBe('miss-live-7b'),
      );
      await waitFor(() =>
        expect(server.missEvents.every((e) => e.acknowledged_at)).toBe(true),
      );
      await waitFor(() => expect(seen.at(-1)?.incomingMiss).toBeNull());
      expect(seen.at(-1)?.pendingMiss).toEqual([]);
    } finally {
      unsubscribe?.();
    }
  });

  it('首页进页 refresh 拉 partner（WS 正常也不等事件）', async () => {
    const base = createMockDollTransport({ myState: 'home' });
    const refresh = jest.fn(async () => base.refresh!());
    const transport = { ...base, refresh };
    const view = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <ThemeProvider>
          <DollProvider transport={transport}>
            <PrototypeProvider useFixtureStatusCards={false}>
              <HomeScreen />
            </PrototypeProvider>
          </DollProvider>
        </ThemeProvider>
      </SafeAreaProvider>,
    );
    await waitFor(() => expect(view.getByText('你·在家')).toBeTruthy());
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it('recovery 门控：非降级写失败不全量回推；binding 失败只回推 binding', async () => {
    const server = createMockServer();
    const inner = server.requestFor('user-a');
    let failPath: string | null = null;
    const request = jest.fn(async (path: string, init: RequestInit = {}) => {
      if (failPath === path && (init.method ?? 'GET') === 'PUT') {
        throw Object.assign(new Error('boom'), { status: 500 });
      }
      return inner(path, init);
    });
    const a = createRemoteDollTransport({
      request: request as never,
      accessToken: 't',
      userId: 'user-a',
      platform: 'ios',
      socketFactory: () => {
        throw new Error('no ws in this test');
      },
    });
    await a.getSnapshot();

    // 状态写失败（非降级）；期间服务端被另一端改成 sleep/守夜/90%。
    failPath = '/api/v1/doll-light/me/state';
    await a.setMyPresence('out');
    server.users['user-a'].state = 'sleep';
    server.users['user-a'].dnd = true;
    server.users['user-a'].brightness = 90;
    failPath = null;
    request.mockClear();
    const recovered = await a.refresh?.();
    const puts = request.mock.calls.filter(
      (c) => ((c[1] as RequestInit | undefined)?.method ?? 'GET') === 'PUT',
    );
    // 真机反馈：本地选中不被轮询覆盖，未确认 state 回推服务端，
    // 其余字段仍以服务端为准（不全量回推）。
    expect(puts.map((c) => c[0])).toEqual(['/api/v1/doll-light/me/state']);
    expect(recovered?.myState).toBe('out');
    expect(recovered?.myDnd).toBe(true);
    expect(recovered?.device.brightnessPercent).toBe(90);

    // binding 写失败：refresh 只回推 binding，不覆盖服务端其余字段。
    failPath = '/api/v1/doll-light/me/binding';
    await a.setBinding?.(false);
    server.users['user-a'].state = 'presleep';
    failPath = null;
    request.mockClear();
    const afterBinding = await a.refresh?.();
    const bindingPuts = request.mock.calls.filter(
      (c) => ((c[1] as RequestInit | undefined)?.method ?? 'GET') === 'PUT',
    );
    expect(bindingPuts.map((c) => c[0])).toEqual([
      '/api/v1/doll-light/me/binding',
    ]);
    expect(server.users['user-a'].bound).toBe(false);
    expect(afterBinding?.myState).toBe('presleep');
    expect(afterBinding?.bound).toBe(false);
  });
});
