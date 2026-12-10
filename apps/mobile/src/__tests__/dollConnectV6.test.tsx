/**
 * doll-light-v5 票06：连接玩偶入口与占位页。
 * 入口文案随 bound/deviceLabel/访客态变化；占位页手动绑定/解绑经
 * DollProvider.setBinding 回填；访客零后端请求；未配对 403 降级文案
 * 合理且降级期绑定在恢复后回推后端。
 */
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ProfileScreen from '@/app/(tabs)/profile';
import DollConnectScreen from '@/app/doll/connect';
import { createRemoteDollTransport } from '@/api/dollLight';
import { createMockDollTransport, DollProvider } from '@/doll/DollProvider';
import type { DollSnapshot, DollTransport } from '@/doll/protocol';

const mockRequest = jest.fn(async () => {
  throw new Error('guest must not call backend');
});
const mockAuth: {
  status: string;
  user: Record<string, unknown> | null;
  accessToken: string | null;
  guestMode: boolean;
  request: typeof mockRequest;
  logout: jest.Mock;
} = {
  status: 'authenticated',
  user: {
    id: 'user-1',
    email: 'me@example.com',
    nickname: '小满',
    avatar_key: 'peach',
    gender: 'female',
    created_at: '2026-11-16T00:00:00Z',
  },
  accessToken: 'token-1',
  guestMode: false,
  request: mockRequest,
  logout: jest.fn(async () => undefined),
};

jest.mock('@/auth/AuthContext', () => ({
  useAuth: () => mockAuth,
  useOptionalAuth: () => mockAuth,
}));

jest.mock('@/couples/CoupleContext', () => ({
  useCouple: () => ({ couple: null, unlinkCouple: jest.fn(async () => undefined) }),
}));

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

function setLoggedIn() {
  mockAuth.status = 'authenticated';
  mockAuth.user = {
    id: 'user-1',
    email: 'me@example.com',
    nickname: '小满',
    avatar_key: 'peach',
    gender: 'female',
    created_at: '2026-11-16T00:00:00Z',
  };
  mockAuth.accessToken = 'token-1';
  mockAuth.guestMode = false;
}

function setGuest() {
  mockAuth.status = 'anonymous';
  mockAuth.user = null;
  mockAuth.accessToken = null;
  mockAuth.guestMode = true;
}

async function renderProfile(transport: DollTransport) {
  return render(
    <SafeAreaProvider initialMetrics={metrics}>
      <DollProvider transport={transport}>
        <ProfileScreen />
      </DollProvider>
    </SafeAreaProvider>,
  );
}

async function renderConnect(transport?: DollTransport) {
  return render(
    <SafeAreaProvider initialMetrics={metrics}>
      <DollProvider transport={transport}>
        <DollConnectScreen />
      </DollProvider>
    </SafeAreaProvider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  setLoggedIn();
});

describe('票06 我的页连接玩偶入口', () => {
  it('已绑定：第三张设置卡显示已绑定与设备名，点击进连接页', async () => {
    const transport = createMockDollTransport({
      bound: true,
      deviceLabel: '小熊玩偶',
      mode: 'remote',
    });
    const screen = await renderProfile(transport);
    expect(screen.getByText('连接玩偶 · 已绑定')).toBeTruthy();
    expect(screen.getByText(/小熊玩偶/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('连接玩偶'));
    expect(router.push).toHaveBeenCalledWith('/doll/connect');
  });

  it('未绑定：显示未绑定，点击进连接页', async () => {
    const transport = createMockDollTransport({ bound: false, mode: 'remote' });
    const screen = await renderProfile(transport);
    expect(screen.getByText('连接玩偶 · 未绑定')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('连接玩偶'));
    expect(router.push).toHaveBeenCalledWith('/doll/connect');
  });

  it('访客：显示登录后绑定，点击只提示、不进连接页、不发后端请求', async () => {
    setGuest();
    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <DollProvider>
          <ProfileScreen />
        </DollProvider>
      </SafeAreaProvider>,
    );
    expect(screen.getByText('连接玩偶 · 登录后绑定')).toBeTruthy();
    expect(screen.queryByText(/访客模式下不会连接后端/)).toBeNull();
    await fireEvent.press(screen.getByLabelText('连接玩偶'));
    expect(screen.getByText(/访客模式下不会连接后端/)).toBeTruthy();
    expect(router.push).not.toHaveBeenCalledWith('/doll/connect');
    expect(mockRequest).not.toHaveBeenCalled();
  });
});

describe('票06 连接玩偶占位页', () => {
  it('未绑定：明说蓝牙即将支持、不冒充已连硬件，手动绑定后回填已绑定', async () => {
    const base = createMockDollTransport({ bound: false, mode: 'remote' });
    const setBinding = jest.fn(async (bound: boolean) => base.setBinding!(bound));
    const transport: DollTransport = { ...base, setBinding };
    const screen = await renderConnect(transport);
    expect(screen.getByText('未绑定')).toBeTruthy();
    expect(screen.getAllByText(/蓝牙配对即将支持/).length).toBeGreaterThan(0);
    expect(screen.getByText(/不代表已通过蓝牙连接/)).toBeTruthy();
    // 票07 孤行：副标题与卡副文缩短，不再拖出孤字行。
    expect(screen.getAllByText('蓝牙配对即将支持')).toHaveLength(2);
    expect(screen.getByText('绑定后对方才能看到你的灯语')).toBeTruthy();

    await fireEvent.press(screen.getByText('手动绑定'));
    await waitFor(() => expect(setBinding).toHaveBeenCalledWith(true, undefined));
    await waitFor(() => expect(screen.getByText('已绑定')).toBeTruthy());
    expect(screen.getByText('手动解绑')).toBeTruthy();
  });

  it('已绑定：显示设备名，手动解绑后回填未绑定', async () => {
    const base = createMockDollTransport({
      bound: true,
      deviceLabel: '小熊玩偶',
      mode: 'remote',
    });
    const setBinding = jest.fn(async (bound: boolean) => base.setBinding!(bound));
    const transport: DollTransport = { ...base, setBinding };
    const screen = await renderConnect(transport);
    expect(screen.getByText('已绑定')).toBeTruthy();
    expect(screen.getByText(/小熊玩偶/)).toBeTruthy();

    await fireEvent.press(screen.getByText('手动解绑'));
    await waitFor(() => expect(setBinding).toHaveBeenCalledWith(false, undefined));
    await waitFor(() => expect(screen.getByText('未绑定')).toBeTruthy());
    expect(screen.getByText('手动绑定')).toBeTruthy();
  });

  it('访客直达连接页：提示登录后绑定，无绑定按钮、不发后端请求', async () => {
    setGuest();
    const screen = await renderConnect();
    expect(screen.getByText(/登录后即可绑定玩偶/)).toBeTruthy();
    expect(screen.queryByText('手动绑定')).toBeNull();
    expect(screen.queryByText('手动解绑')).toBeNull();
    await fireEvent.press(screen.getByText('去登录'));
    expect(router.push).toHaveBeenCalledWith('/login');
    expect(mockRequest).not.toHaveBeenCalled();
  });

  it('未配对降级：文案说明暂存本机、配对后同步，仍可手动绑定', async () => {
    const transport = createMockDollTransport({
      bound: false,
      mode: 'remote',
      degraded: true,
    });
    const screen = await renderConnect(transport);
    expect(screen.getByText(/尚未与伴侣配对/)).toBeTruthy();
    expect(screen.getByText(/配对后会自动同步/)).toBeTruthy();
    await fireEvent.press(screen.getByText('手动绑定'));
    await waitFor(() => expect(screen.getByText('已绑定')).toBeTruthy());
  });
});

describe('票06 降级期绑定恢复回推', () => {
  it('403 降级时手动绑定走本地，配对恢复后 refresh 回推 binding 到后端', async () => {
    let paired = false;
    const server = { bound: false };
    const meShape = () => ({
      state: 'home' as const,
      dnd_enabled: false,
      brightness_percent: 68,
      bound: server.bound,
      bound_at: server.bound ? '2026-12-11T00:00:00Z' : null,
      device_label: null,
      updated_at: '2026-12-11T00:00:00Z',
      heartbeat_at: '2026-12-11T00:00:00Z',
    });
    const request = jest.fn(async (path: string, init: RequestInit = {}) => {
      if (!paired) {
        throw Object.assign(new Error('Couple membership is required'), {
          status: 403,
        });
      }
      const method = init.method ?? 'GET';
      const body = init.body ? JSON.parse(init.body as string) : {};
      if (path === '/api/v1/doll-light/me' && method === 'GET') return meShape();
      if (path === '/api/v1/doll-light/me/binding' && method === 'PUT') {
        server.bound = body.bound;
        return meShape();
      }
      if (path === '/api/v1/doll-light/me/state') return meShape();
      if (path === '/api/v1/doll-light/me/dnd') return meShape();
      if (path === '/api/v1/doll-light/me/brightness') return meShape();
      if (path === '/api/v1/doll-light/partner') {
        return {
          effective_state: 'lost',
          state: null,
          bound: false,
          dnd_enabled: false,
          updated_at: null,
          heartbeat_at: null,
        };
      }
      if (path === '/api/v1/doll-light/miss/pending') return { items: [] };
      if (path === '/api/v1/couples/me') return { id: 'couple-1' };
      throw new Error(`unexpected ${method} ${path}`);
    });
    const transport = createRemoteDollTransport({
      request: request as never,
      accessToken: 't',
      userId: 'user-1',
      socketFactory: () => {
        throw new Error('no ws in test');
      },
    });
    const degradedSnap: DollSnapshot = await transport.getSnapshot();
    expect(degradedSnap.degraded).toBe(true);
    const localSnap = await transport.setBinding!(true);
    expect(localSnap.bound).toBe(true);
    expect(server.bound).toBe(false);

    paired = true;
    const recovered = await transport.refresh!();
    expect(server.bound).toBe(true);
    expect(recovered.degraded).toBe(false);
    expect(recovered.bound).toBe(true);
  });
});
