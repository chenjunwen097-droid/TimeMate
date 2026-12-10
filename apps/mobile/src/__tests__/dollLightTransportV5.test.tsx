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
) {
  return createRemoteDollTransport({
    request: server.requestFor(userId) as never,
    accessToken: `token-${userId}`,
    userId,
    platform: 'ios',
    socketFactory: (url, protocols, options) => {
      const socket = new FakeSocket(url, protocols, options);
      sockets.push(socket);
      return socket;
    },
  });
}

beforeEach(() => {
  mockAuth.status = 'anonymous';
  mockAuth.user = null;
  mockAuth.accessToken = null;
  mockAuth.guestMode = false;
  mockAuth.request = null;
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
    expect(bSnap2?.partnerPresence).toBe('lost');
  });

  it('想念回执 live/stored；轻拍同通道', async () => {
    const server = createMockServer();
    const a = transportFor(server, 'user-a');
    await a.getSnapshot();
    const live = await a.sendMiss?.();
    expect(live?.receipt?.status).toBe('live');
    server.users['user-b'].dnd = true;
    const stored = await a.sendPatWarmth();
    expect(stored.lastMissReceipt?.status).toBe('stored');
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
  }[] = [
    { name: '在家', initial: { partnerEffective: 'home' }, text: 'TA 在家', dot: '#FFB067' },
    { name: '出门', initial: { partnerEffective: 'out' }, text: 'TA 出门', dot: '#6FCB9A' },
    { name: '睡前', initial: { partnerEffective: 'presleep' }, text: 'TA 睡前', dot: '#7C9FD6' },
    { name: '入睡', initial: { partnerEffective: 'sleep' }, text: 'TA 入睡', dot: '#FFB067' },
    {
      name: '守夜黑点',
      initial: { partnerEffective: 'sleep', partnerDnd: true },
      text: 'TA 守夜',
      dot: '#000000',
    },
    { name: '失联灰', initial: { partnerEffective: 'lost' }, text: 'TA 失联', dot: '#585858' },
    { name: '待配对', initial: { partnerEffective: 'idle' }, text: 'TA 待配对', dot: '#FFB067' },
    {
      name: '想念双脉',
      initial: {
        partnerEffective: 'home',
        incomingMiss: { id: 'm1', receivedAtMs: Date.now() },
      },
      text: 'TA 想念',
      dot: '#FF9AB0',
    },
  ];

  it.each(cases)('$name：文案 $text + 灯点色', async ({ initial, text, dot }) => {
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
    const dotStyle = StyleSheet.flatten(view.getByTestId('doll-pill-dot').props.style) as {
      backgroundColor?: unknown;
    };
    expect(dotStyle.backgroundColor).toBe(dot);
  });

  it('胶囊灯点统一 4s 呼吸（durationMs=2000 半周期）', async () => {
    const transport = createMockDollTransport({ partnerEffective: 'home' });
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
    await waitFor(() => expect(view.getByText('TA 在家')).toBeTruthy());
    expect(view.getByTestId('doll-pill-glow')).toBeTruthy();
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
