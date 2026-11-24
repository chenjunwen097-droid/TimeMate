import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import PairingScreen from '@/app/pairing';
import { AuthProvider } from '@/auth/AuthContext';
import { CoupleProvider } from '@/couples/CoupleContext';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
  WHEN_UNLOCKED: 1,
}));

jest.mock('expo-router', () => ({
  Redirect: ({ href }: { href: string }) => {
    const React = jest.requireActual<typeof import('react')>('react');
    const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
    return React.createElement(Text, { testID: 'pairing-redirect' }, href);
  },
  router: {
    back: jest.fn(),
    canGoBack: jest.fn(() => true),
    push: jest.fn(),
    replace: jest.fn(),
  },
  useLocalSearchParams: jest.fn(() => ({})),
}));

const mockedSecureStore = jest.mocked(SecureStore);
const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};
const user = {
  id: 'user-1',
  email: 'alice@example.com',
  created_at: '2026-11-15T10:00:00Z',
};
const partner = {
  id: 'user-2',
  email: 'bob@example.com',
};
const now = new Date();
const invitation = {
  id: 'invitation-1',
  code: '123456',
  created_at: now.toISOString(),
  expires_at: new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString(),
};
const couple = {
  id: 'couple-1',
  partner,
  created_at: now.toISOString(),
};

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

function apiError(status: number, code: string): Response {
  return jsonResponse({ error: { code, message: code } }, status);
}

async function renderPairing(fetchMock: jest.Mock) {
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  return await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <AuthProvider>
        <CoupleProvider>
          <PairingScreen />
        </CoupleProvider>
      </AuthProvider>
    </SafeAreaProvider>,
  );
}

describe('mobile Couple pairing', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (useLocalSearchParams as jest.Mock).mockReturnValue({});
    mockedSecureStore.getItemAsync.mockResolvedValue(
      JSON.stringify({ accessToken: 'access', refreshToken: 'refresh' }),
    );
  });

  it('creates and displays an active six-digit invitation', async () => {
    const fetchMock = jest.fn(async (input: string) => {
      if (input.endsWith('/auth/me')) return jsonResponse(user);
      if (input.endsWith('/couples/me')) return apiError(404, 'couple_not_found');
      if (input.endsWith('/couples/invitations/active')) {
        return apiError(404, 'invitation_not_active');
      }
      if (input.endsWith('/couples/invitations')) return jsonResponse(invitation, 201);
      throw new Error(`Unexpected request: ${input}`);
    });
    const screen = await renderPairing(fetchMock);

    const createButton = await screen.findByText('创建邀请');
    await fireEvent.press(createButton);

    expect(await screen.findByText('123 456')).toBeTruthy();
    expect(screen.getByText(/24 小时内有效/)).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/couples/invitations'),
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('restores an active invitation when the pairing screen is reopened', async () => {
    const fetchMock = jest.fn(async (input: string) => {
      if (input.endsWith('/auth/me')) return jsonResponse(user);
      if (input.endsWith('/couples/me')) return apiError(404, 'couple_not_found');
      if (input.endsWith('/couples/invitations/active')) return jsonResponse(invitation);
      throw new Error(`Unexpected request: ${input}`);
    });
    const screen = await renderPairing(fetchMock);

    expect(await screen.findByText('123 456')).toBeTruthy();
    expect(screen.queryByText('创建邀请')).toBeNull();
  });

  it('redeems a six-digit code and enters the paired state', async () => {
    const fetchMock = jest.fn(async (input: string, init?: RequestInit) => {
      if (input.endsWith('/auth/me')) return jsonResponse(user);
      if (input.endsWith('/couples/me')) return apiError(404, 'couple_not_found');
      if (input.endsWith('/couples/invitations/active')) {
        return apiError(404, 'invitation_not_active');
      }
      if (input.endsWith('/couples/bind')) {
        expect(JSON.parse(String(init?.body))).toEqual({ code: '654321' });
        return jsonResponse(couple, 201);
      }
      throw new Error(`Unexpected request: ${input}`);
    });
    const screen = await renderPairing(fetchMock);

    await fireEvent.changeText(
      await screen.findByLabelText('邀请码'),
      '654321',
    );
    await fireEvent.press(screen.getByText('确认配对'));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/couples/bind'),
        expect.objectContaining({ method: 'POST' }),
      ),
    );
    expect(await screen.findByTestId('pairing-redirect')).toBeTruthy();
    expect(screen.queryByText('创建邀请')).toBeNull();
  });

  it('shows an actionable Chinese message for an expired code', async () => {
    const fetchMock = jest.fn(async (input: string) => {
      if (input.endsWith('/auth/me')) return jsonResponse(user);
      if (input.endsWith('/couples/me')) return apiError(404, 'couple_not_found');
      if (input.endsWith('/couples/invitations/active')) {
        return apiError(404, 'invitation_not_active');
      }
      if (input.endsWith('/couples/bind')) return apiError(410, 'invitation_expired');
      throw new Error(`Unexpected request: ${input}`);
    });
    const screen = await renderPairing(fetchMock);

    await fireEvent.changeText(
      await screen.findByLabelText('邀请码'),
      '654321',
    );
    await fireEvent.press(screen.getByText('确认配对'));

    expect(
      await screen.findByText('这个邀请已过期，请让对方重新生成邀请码。'),
    ).toBeTruthy();
  });

  it('shows an actionable Chinese message for an unknown code', async () => {
    const fetchMock = jest.fn(async (input: string) => {
      if (input.endsWith('/auth/me')) return jsonResponse(user);
      if (input.endsWith('/couples/me')) return apiError(404, 'couple_not_found');
      if (input.endsWith('/couples/invitations/active')) {
        return apiError(404, 'invitation_not_active');
      }
      if (input.endsWith('/couples/bind')) return apiError(404, 'invitation_not_found');
      throw new Error(`Unexpected request: ${input}`);
    });
    const screen = await renderPairing(fetchMock);

    await fireEvent.changeText(
      await screen.findByLabelText('邀请码'),
      '000000',
    );
    await fireEvent.press(screen.getByText('确认配对'));

    expect(
      await screen.findByText('没有找到这个邀请码，请检查六位数字。'),
    ).toBeTruthy();
  });

  it('does not show invitation controls to an already paired user', async () => {
    const fetchMock = jest.fn(async (input: string) => {
      if (input.endsWith('/auth/me')) return jsonResponse(user);
      if (input.endsWith('/couples/me')) return jsonResponse(couple);
      throw new Error(`Unexpected request: ${input}`);
    });
    const screen = await renderPairing(fetchMock);

    expect(await screen.findByTestId('pairing-redirect')).toBeTruthy();
    expect(screen.queryByText('创建邀请')).toBeNull();
    expect(screen.queryByLabelText('邀请码')).toBeNull();
  });

  it('syncs app brand mark, confirms returning to login, and lets unpaired users enter the app', async () => {
    const fetchMock = jest.fn(async (input: string) => {
      if (input.endsWith('/auth/me')) return jsonResponse(user);
      if (input.endsWith('/couples/me')) return apiError(404, 'couple_not_found');
      if (input.endsWith('/couples/invitations/active')) {
        return apiError(404, 'invitation_not_active');
      }
      throw new Error(`Unexpected request: ${input}`);
    });
    const screen = await renderPairing(fetchMock);

    expect(await screen.findByLabelText('TimeMate 品牌图标')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('返回登录页'));
    expect(screen.getByText('返回登录页？')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('取消'));
    expect(router.replace).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByText('暂不配对，先进入 App'));
    expect(router.replace).toHaveBeenCalledWith('/');
  });

  it('shows only a back icon returning to Profile and hides onboarding skip actions when opened from Profile', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ from: 'profile' });
    const fetchMock = jest.fn(async (input: string) => {
      if (input.endsWith('/auth/me')) return jsonResponse(user);
      if (input.endsWith('/couples/me')) return apiError(404, 'couple_not_found');
      if (input.endsWith('/couples/invitations/active')) {
        return apiError(404, 'invitation_not_active');
      }
      throw new Error(`Unexpected request: ${input}`);
    });
    const screen = await renderPairing(fetchMock);

    const backButton = await screen.findByLabelText('返回');
    expect(screen.queryByLabelText('返回登录页')).toBeNull();
    expect(screen.queryByText('暂不配对，先进入 App')).toBeNull();
    expect(screen.queryByText(/书房/)).toBeNull();

    await fireEvent.press(backButton);
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(router.replace).not.toHaveBeenCalledWith('/login');
  });
});
