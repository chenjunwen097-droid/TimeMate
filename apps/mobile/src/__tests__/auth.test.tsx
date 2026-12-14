import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { useEffect } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import LoginScreen from '@/app/(auth)/login';
import RegisterScreen from '@/app/(auth)/register';
import { AUTH_STORAGE_KEY, AuthProvider, useAuth } from '@/auth/AuthContext';
import { AUTH_USER_CACHE_KEY } from '@/auth/tokenStorage';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
  WHEN_UNLOCKED: 1,
}));
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({}),
  router: {
    back: jest.fn(),
    push: jest.fn(),
    replace: jest.fn(),
  },
}));

const mockedSecureStore = jest.mocked(SecureStore);

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

const user = {
  id: 'user-1',
  email: 'lin@example.com',
  nickname: '小林',
  created_at: '2026-11-15T10:00:00Z',
};

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

function AuthHarness() {
  const { status, user: currentUser, guestMode, login, logout, register } = useAuth();
  return (
    <View>
      <Text testID="auth-status">{status}</Text>
      <Text testID="guest-mode">{guestMode ? 'guest' : 'member'}</Text>
      <Text>{currentUser?.email ?? ''}</Text>
      <Pressable
        accessibilityLabel="执行登录"
        onPress={() => void login('lin@example.com', 'correct horse battery staple')}
      >
        <Text>执行登录</Text>
      </Pressable>
      <Pressable
        accessibilityLabel="执行注册"
        onPress={() =>
          void register('新朋友', 'new@example.com', 'correct horse battery staple')
        }
      >
        <Text>执行注册</Text>
      </Pressable>
      <Pressable accessibilityLabel="执行登出" onPress={() => void logout()}>
        <Text>执行登出</Text>
      </Pressable>
    </View>
  );
}

async function renderAuth(component: React.ReactElement) {
  return await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <AuthProvider>{component}</AuthProvider>
    </SafeAreaProvider>,
  );
}

describe('mobile authentication', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    globalThis.fetch = jest.fn() as unknown as typeof fetch;
  });

  it('restores a valid stored session into the authenticated shell state', async () => {
    mockedSecureStore.getItemAsync.mockResolvedValue(
      JSON.stringify({ accessToken: 'stored-access', refreshToken: 'stored-refresh' }),
    );
    (globalThis.fetch as jest.Mock).mockResolvedValueOnce(jsonResponse(user));

    const screen = await renderAuth(<AuthHarness />);

    await waitFor(() => expect(screen.getByTestId('auth-status').props.children).toBe('authenticated'));
    expect(screen.getByText('lin@example.com')).toBeTruthy();
    expect(mockedSecureStore.getItemAsync).toHaveBeenCalledWith(AUTH_STORAGE_KEY);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it('refreshes an expired access token once, persists rotation, and retries current user', async () => {
    mockedSecureStore.getItemAsync.mockResolvedValue(
      JSON.stringify({ accessToken: 'expired-access', refreshToken: 'old-refresh' }),
    );
    (globalThis.fetch as jest.Mock)
      .mockResolvedValueOnce(
        jsonResponse({ error: { code: 'authentication_error', message: 'expired' } }, 401),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          access_token: 'new-access',
          refresh_token: 'new-refresh',
          token_type: 'bearer',
          user,
        }),
      )
      .mockResolvedValueOnce(jsonResponse(user));

    const screen = await renderAuth(<AuthHarness />);

    await waitFor(() => expect(screen.getByTestId('auth-status').props.children).toBe('authenticated'));
    expect(globalThis.fetch).toHaveBeenCalledTimes(3);
    const savedSession = JSON.parse(mockedSecureStore.setItemAsync.mock.calls[0][1]);
    expect(savedSession).toEqual({
      accessToken: 'new-access',
      refreshToken: 'new-refresh',
    });
  });

  it('stores login tokens, then clears them on logout', async () => {
    mockedSecureStore.getItemAsync.mockResolvedValue(null);
    (globalThis.fetch as jest.Mock)
      .mockResolvedValueOnce(
        jsonResponse({
          access_token: 'login-access',
          refresh_token: 'login-refresh',
          token_type: 'bearer',
          user,
        }),
      )
      .mockResolvedValueOnce(jsonResponse({}, 204));

    const screen = await renderAuth(<AuthHarness />);
    await waitFor(() => expect(screen.getByTestId('auth-status').props.children).toBe('anonymous'));

    await fireEvent.press(screen.getByText('执行登录'));
    await waitFor(() => expect(screen.getByTestId('auth-status').props.children).toBe('authenticated'));
    expect(mockedSecureStore.setItemAsync).toHaveBeenCalledWith(
      AUTH_STORAGE_KEY,
      JSON.stringify({ accessToken: 'login-access', refreshToken: 'login-refresh' }),
      { keychainAccessible: 1 },
    );

    await fireEvent.press(screen.getByText('执行登出'));
    await waitFor(() => expect(screen.getByTestId('auth-status').props.children).toBe('anonymous'));
    expect(mockedSecureStore.deleteItemAsync).toHaveBeenCalledWith(AUTH_STORAGE_KEY, {
      keychainAccessible: 1,
    });
  });

  it('submits email and password from the login screen', async () => {
    mockedSecureStore.getItemAsync.mockResolvedValue(null);
    (globalThis.fetch as jest.Mock).mockResolvedValueOnce(
      jsonResponse({
        access_token: 'form-access',
        refresh_token: 'form-refresh',
        token_type: 'bearer',
        user,
      }),
    );

    const screen = await renderAuth(<LoginScreen />);

    await fireEvent.changeText(screen.getByLabelText('邮箱'), 'lin@example.com');
    await fireEvent.changeText(
      screen.getByLabelText('密码'),
      'correct horse battery staple',
    );
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: '登录' }).props.accessibilityState.disabled,
      ).toBe(false),
    );
    await fireEvent.press(screen.getByRole('button', { name: '登录' }));

    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(1));
    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/auth/login'),
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          email: 'lin@example.com',
          password: 'correct horse battery staple',
        }),
      }),
    );
  });

  it('requires and submits a nickname from the registration screen', async () => {
    mockedSecureStore.getItemAsync.mockResolvedValue(null);
    (globalThis.fetch as jest.Mock).mockResolvedValueOnce(
      jsonResponse({
        access_token: 'register-access',
        refresh_token: 'register-refresh',
        token_type: 'bearer',
        user: { ...user, email: 'new@example.com', nickname: '小满' },
      }),
    );

    const screen = await renderAuth(<RegisterScreen />);

    await fireEvent.changeText(screen.getByLabelText('昵称'), '小满');
    await fireEvent.changeText(screen.getByLabelText('邮箱'), 'new@example.com');
    await fireEvent.changeText(
      screen.getByLabelText('密码'),
      'correct horse battery staple',
    );
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: '创建账号' }).props.accessibilityState.disabled,
      ).toBe(false),
    );
    await fireEvent.press(screen.getByRole('button', { name: '创建账号' }));

    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(1));
    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/auth/register'),
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          nickname: '小满',
          email: 'new@example.com',
          password: 'correct horse battery staple',
        }),
      }),
    );
  });

  it('deduplicates concurrent 401 refreshes into a single refresh request', async () => {
    mockedSecureStore.getItemAsync.mockImplementation(async (key) => {
      if (key === AUTH_STORAGE_KEY) {
        return JSON.stringify({ accessToken: 'expired-access', refreshToken: 'old-refresh' });
      }
      if (key === AUTH_USER_CACHE_KEY) {
        return JSON.stringify(user);
      }
      return null;
    });

    let refreshCount = 0;
    (globalThis.fetch as jest.Mock).mockImplementation(async (url: string, init?: RequestInit) => {
      const authHeader =
        init?.headers instanceof Headers
          ? init.headers.get('Authorization')
          : (init?.headers as Record<string, string> | undefined)?.Authorization;
      if (url.endsWith('/api/v1/auth/me')) {
        return jsonResponse(user);
      }
      if (url.endsWith('/api/v1/auth/refresh')) {
        refreshCount += 1;
        return jsonResponse({
          access_token: 'fresh-access',
          refresh_token: 'fresh-refresh',
          token_type: 'bearer',
          user,
        });
      }
      if (authHeader !== 'Bearer fresh-access') {
        return jsonResponse({ error: { code: 'authentication_error', message: 'expired' } }, 401);
      }
      return jsonResponse({ ok: url });
    });

    let capturedRequest: (<T>(path: string) => Promise<T>) | null = null;
    function ConcurrentHarness() {
      const auth = useAuth();
      useEffect(() => {
        capturedRequest = auth.request;
      }, [auth.request]);
      return <Text testID="auth-status">{auth.status}</Text>;
    }

    const screen = await renderAuth(<ConcurrentHarness />);
    await waitFor(() => expect(screen.getByTestId('auth-status').props.children).toBe('authenticated'));

    let results: { ok: string }[] = [];
    await act(async () => {
      results = await Promise.all([
        capturedRequest!<{ ok: string }>('/api/v1/a'),
        capturedRequest!<{ ok: string }>('/api/v1/b'),
        capturedRequest!<{ ok: string }>('/api/v1/c'),
      ]);
    });

    expect(refreshCount).toBe(1);
    expect(results).toEqual([
      { ok: expect.stringContaining('/api/v1/a') },
      { ok: expect.stringContaining('/api/v1/b') },
      { ok: expect.stringContaining('/api/v1/c') },
    ]);
  });

  it('keeps stored session and cached user on transient startup network errors', async () => {
    mockedSecureStore.getItemAsync.mockImplementation(async (key) => {
      if (key === AUTH_STORAGE_KEY) {
        return JSON.stringify({ accessToken: 'stored-access', refreshToken: 'stored-refresh' });
      }
      if (key === AUTH_USER_CACHE_KEY) {
        return JSON.stringify(user);
      }
      return null;
    });
    (globalThis.fetch as jest.Mock).mockRejectedValue(new Error('Network offline'));

    const screen = await renderAuth(<AuthHarness />);

    await waitFor(() => expect(screen.getByTestId('auth-status').props.children).toBe('authenticated'));
    expect(screen.getByText('lin@example.com')).toBeTruthy();
    expect(mockedSecureStore.deleteItemAsync).not.toHaveBeenCalled();
  });

  it('starts unauthenticated users in guest mode so cold start lands on home', async () => {
    mockedSecureStore.getItemAsync.mockResolvedValue(null);
    const screen = await renderAuth(<AuthHarness />);
    await waitFor(() =>
      expect(screen.getByTestId('auth-status').props.children).toBe('anonymous'),
    );
    expect(screen.getByTestId('guest-mode').props.children).toBe('guest');
  });

  it('syncs the app brand mark, supports returning to login from register, and allows returning to guest experience from login', async () => {
    const loginScreen = await renderAuth(<LoginScreen />);
    expect(loginScreen.getByLabelText('TimeMate 品牌图标')).toBeTruthy();
    await fireEvent.press(loginScreen.getByLabelText('暂不登录，返回体验'));
    expect(router.replace).toHaveBeenCalledWith('/');

    jest.clearAllMocks();
    const registerScreen = await renderAuth(<RegisterScreen />);
    expect(registerScreen.getByLabelText('TimeMate 品牌图标')).toBeTruthy();
    await fireEvent.press(registerScreen.getByLabelText('返回登录页'));
    expect(router.replace).toHaveBeenCalledWith('/login');
  });

  it('shows explicit minimum 8-character password and email validation messages on register', async () => {
    mockedSecureStore.getItemAsync.mockResolvedValue(null);
    const screen = await renderAuth(<RegisterScreen />);
    expect(screen.getByText('密码（至少 8 位字符）')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('昵称'), '小满');
    await fireEvent.changeText(screen.getByLabelText('邮箱'), 'invalid-email');
    await fireEvent.changeText(screen.getByLabelText('密码'), '1234567');
    await fireEvent.press(screen.getByText('创建账号'));
    expect(await screen.findByText('请输入有效的邮箱地址')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('邮箱'), 'new@example.com');
    await fireEvent.press(screen.getByText('创建账号'));
    expect(await screen.findByText('密码至少需要 8 个字符')).toBeTruthy();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });
});
