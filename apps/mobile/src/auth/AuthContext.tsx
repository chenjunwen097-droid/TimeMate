import {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  authApi,
  AuthApiError,
  requestWithAuth,
  sessionFromAuthResponse,
} from './authClient';
import { clearMessageCaches } from '@/messages/messageCache';
import { removePushRegistration } from '@/push/pushRegistration';

import { resolvePostLoginRedirect } from '@/utils/postLoginRedirect';

import { authSessionStorage } from './tokenStorage';
import { AuthResponse, AuthSession, AuthUser, ProfileChanges } from './types';

export { AUTH_STORAGE_KEY } from './tokenStorage';

export type AuthStatus = 'loading' | 'anonymous' | 'authenticated';

interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  accessToken: string | null;
  /** Stable getter: latest token without rebuilding dependents on refresh. */
  getAccessToken: () => string | null;
  guestMode: boolean;
  enterGuestMode: () => void;
  /** 登录成功后落点（白名单校验后），守卫重定向用。 */
  postLoginRedirect: string;
  setPostLoginRedirect: (next: unknown) => void;
  login: (email: string, password: string) => Promise<void>;
  register: (nickname: string, email: string, password: string) => Promise<void>;
  updateProfile: (changes: ProfileChanges) => Promise<AuthUser>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  deleteAccount: (password: string) => Promise<void>;
  resendEmailVerification: () => Promise<void>;
  confirmEmailVerification: (code: string) => Promise<void>;
  logout: () => Promise<void>;
  request: <T>(path: string, init?: RequestInit) => Promise<T>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [session, setSession] = useState<AuthSession | null>(null);
  // 未登录冷启动直接进访客首页；登录成功后 guestMode 关闭，退出/注销后回到访客态。
  const [guestMode, setGuestMode] = useState(true);
  const [postLoginRedirect, setPostLoginRedirectState] = useState('/profile');
  const setPostLoginRedirect = useCallback((next: unknown) => {
    setPostLoginRedirectState(resolvePostLoginRedirect(next));
  }, []);
  const sessionRef = useRef<AuthSession | null>(null);
  const refreshInFlightRef = useRef<Promise<AuthSession> | null>(null);

  const commitSession = useCallback((nextSession: AuthSession | null) => {
    sessionRef.current = nextSession;
    setSession(nextSession);
  }, []);

  const refreshSingleFlight = useCallback(
    async (failedAccessToken: string): Promise<AuthSession> => {
      const latest = sessionRef.current;
      if (latest && latest.accessToken !== failedAccessToken) {
        return latest;
      }
      if (refreshInFlightRef.current) {
        return refreshInFlightRef.current;
      }
      if (!latest) {
        throw new AuthApiError(401, 'Authentication is required');
      }

      const refreshTask = (async () => {
        try {
          const refreshed = await authApi.refresh(latest.refreshToken);
          const nextSession = sessionFromAuthResponse(refreshed);
          sessionRef.current = nextSession;
          await authSessionStorage.save(nextSession);
          await authSessionStorage.saveUserCache(refreshed.user);
          setSession(nextSession);
          setUser(refreshed.user);
          return nextSession;
        } catch (refreshError) {
          if (
            refreshError instanceof AuthApiError &&
            (refreshError.status === 401 || refreshError.status === 403)
          ) {
            sessionRef.current = null;
            try {
              await authSessionStorage.clear();
            } catch {
              // Storage errors must not leave stale in-memory auth state.
            }
            clearMessageCaches();
            setSession(null);
            setUser(null);
            setStatus('anonymous');
          }
          throw refreshError;
        } finally {
          refreshInFlightRef.current = null;
        }
      })();

      refreshInFlightRef.current = refreshTask;
      return refreshTask;
    },
    [],
  );

  useEffect(() => {
    let isCurrent = true;

    void (async () => {
      try {
        const storedSession = await authSessionStorage.load();
        if (!storedSession) {
          if (isCurrent) setStatus('anonymous');
          return;
        }

        sessionRef.current = storedSession;
        const restored = await requestWithAuth<AuthUser>(
          '/api/v1/auth/me',
          storedSession,
          {},
          refreshSingleFlight,
        );
        if (!isCurrent) return;

        commitSession(restored.session);
        setUser(restored.data);
        setStatus('authenticated');
        await authSessionStorage.saveUserCache(restored.data);
      } catch (restoreError) {
        const isAuthRejection =
          restoreError instanceof AuthApiError &&
          (restoreError.status === 401 || restoreError.status === 403);

        if (!isAuthRejection && sessionRef.current) {
          const cachedUser = await authSessionStorage.loadUserCache();
          if (isCurrent && cachedUser) {
            setSession(sessionRef.current);
            setUser(cachedUser);
            setStatus('authenticated');
            return;
          }
          // Preserve stored tokens on transient network errors so next launch recovers seamlessly.
          if (isCurrent) {
            commitSession(null);
            setUser(null);
            setStatus('anonymous');
          }
          return;
        }

        try {
          await authSessionStorage.clear();
        } catch {
          // A storage failure must not strand the app in the loading state.
        }
        if (isCurrent) {
          commitSession(null);
          setUser(null);
          setStatus('anonymous');
        }
      }
    })();

    return () => {
      isCurrent = false;
    };
  }, [commitSession, refreshSingleFlight]);

  const applyAuthResponse = useCallback(
    async (response: AuthResponse) => {
      const nextSession = sessionFromAuthResponse(response);
      clearMessageCaches();
      await authSessionStorage.save(nextSession);
      await authSessionStorage.saveUserCache(response.user);
      commitSession(nextSession);
      setGuestMode(false);
      setUser(response.user);
      setStatus('authenticated');
    },
    [commitSession],
  );

  const enterGuestMode = useCallback(() => {
    clearMessageCaches();
    setGuestMode(true);
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const response = await authApi.login(email.trim(), password);
      await applyAuthResponse(response);
    },
    [applyAuthResponse],
  );

  const register = useCallback(
    async (nickname: string, email: string, password: string) => {
      const response = await authApi.register(nickname.trim(), email.trim(), password);
      await applyAuthResponse(response);
    },
    [applyAuthResponse],
  );

  const logout = useCallback(async () => {
    const currentSession = sessionRef.current;
    try {
      if (currentSession) {
        // Detach this phone from the account's pushes before tokens go.
        await removePushRegistration(
          async <T,>(path: string, init?: RequestInit): Promise<T> => {
            const result = await requestWithAuth<T>(
              path,
              currentSession,
              init ?? {},
              refreshSingleFlight,
            );
            return result.data;
          },
        );
        await authApi.logout(currentSession.accessToken, currentSession.refreshToken);
      }
    } finally {
      try {
        await authSessionStorage.clear();
      } catch {
        // Local state still needs to be cleared even if secure storage is unavailable.
      } finally {
        clearMessageCaches();
        setGuestMode(true);
        commitSession(null);
        setUser(null);
        setStatus('anonymous');
      }
    }
  }, [commitSession, refreshSingleFlight]);

  const updateProfile = useCallback(
    async (changes: ProfileChanges) => {
      const activeSession = sessionRef.current;
      if (!activeSession) throw new Error('Authentication is required');
      const updated = await requestWithAuth<AuthUser>(
        '/api/v1/auth/me',
        activeSession,
        {
          method: 'PATCH',
          body: JSON.stringify(changes),
        },
        refreshSingleFlight,
      );
      if (updated.session !== activeSession) {
        commitSession(updated.session);
      }
      setUser(updated.data);
      await authSessionStorage.saveUserCache(updated.data);
      return updated.data;
    },
    [commitSession, refreshSingleFlight],
  );

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      const activeSession = sessionRef.current;
      if (!activeSession) throw new Error('Authentication is required');
      const response = await authApi.changePassword(
        activeSession.accessToken,
        currentPassword,
        newPassword,
      );
      await applyAuthResponse(response);
    },
    [applyAuthResponse],
  );

  const deleteAccount = useCallback(async (password: string) => {
    const activeSession = sessionRef.current;
    if (!activeSession) throw new Error('Authentication is required');
    await authApi.deleteAccount(activeSession.accessToken, password);
    try {
      await authSessionStorage.clear();
    } catch {
      // Local state still cleared below.
    }
    clearMessageCaches();
    setGuestMode(true);
    commitSession(null);
    setUser(null);
    setStatus('anonymous');
  }, [commitSession]);

  const resendEmailVerification = useCallback(async () => {
    if (!user) throw new Error('Authentication is required');
    await authApi.requestEmailVerification(user.email);
  }, [user]);

  const confirmEmailVerification = useCallback(
    async (code: string) => {
      if (!user?.email) throw new Error('Authentication is required');
      await authApi.confirmEmailVerification(user.email, code.trim());
      const updated = { ...user, email_verified: true };
      setUser(updated);
      await authSessionStorage.saveUserCache(updated);
    },
    [user],
  );

  const request = useCallback(
    async <T,>(path: string, init: RequestInit = {}): Promise<T> => {
      const activeSession = sessionRef.current;
      if (!activeSession) throw new Error('Authentication is required');
      const result = await requestWithAuth<T>(
        path,
        activeSession,
        init,
        refreshSingleFlight,
      );
      if (result.session !== activeSession) {
        commitSession(result.session);
      }
      return result.data;
    },
    [commitSession, refreshSingleFlight],
  );

  const getAccessToken = useCallback(
    () => sessionRef.current?.accessToken ?? null,
    [],
  );

  const value: AuthContextValue = useMemo(
    () => ({
      status,
      user,
      accessToken: session?.accessToken ?? null,
      getAccessToken,
      guestMode,
      enterGuestMode,
      postLoginRedirect,
      setPostLoginRedirect,
      login,
      register,
      updateProfile,
      changePassword,
      deleteAccount,
      resendEmailVerification,
      confirmEmailVerification,
      logout,
      request,
    }),
    [
      status,
      user,
      session?.accessToken,
      getAccessToken,
      guestMode,
      enterGuestMode,
      postLoginRedirect,
      setPostLoginRedirect,
      login,
      register,
      updateProfile,
      changePassword,
      deleteAccount,
      resendEmailVerification,
      confirmEmailVerification,
      logout,
      request,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}

export function useOptionalAuth() {
  return useContext(AuthContext);
}
