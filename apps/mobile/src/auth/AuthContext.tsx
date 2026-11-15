import {
  createContext,
  PropsWithChildren,
  useContext,
  useEffect,
  useState,
} from 'react';

import {
  authApi,
  requestWithAuth,
  sessionFromAuthResponse,
} from './authClient';
import { authSessionStorage } from './tokenStorage';
import { AuthSession, AuthUser } from './types';

export { AUTH_STORAGE_KEY } from './tokenStorage';

export type AuthStatus = 'loading' | 'anonymous' | 'authenticated';

interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  accessToken: string | null;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  request: <T>(path: string, init?: RequestInit) => Promise<T>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [session, setSession] = useState<AuthSession | null>(null);

  useEffect(() => {
    let isCurrent = true;

    void (async () => {
      try {
        const storedSession = await authSessionStorage.load();
        if (!storedSession) {
          if (isCurrent) setStatus('anonymous');
          return;
        }

        const restored = await requestWithAuth<AuthUser>(
          '/api/v1/auth/me',
          storedSession,
          {},
          authSessionStorage.save,
        );
        if (!isCurrent) return;

        setSession(restored.session);
        setUser(restored.data);
        setStatus('authenticated');
      } catch {
        try {
          await authSessionStorage.clear();
        } catch {
          // A storage failure must not strand the app in the loading state.
        }
        if (isCurrent) {
          setSession(null);
          setUser(null);
          setStatus('anonymous');
        }
      }
    })();

    return () => {
      isCurrent = false;
    };
  }, []);

  async function applyAuthResponse(
    response: Awaited<ReturnType<typeof authApi.login>>,
  ) {
    const nextSession = sessionFromAuthResponse(response);
    await authSessionStorage.save(nextSession);
    setSession(nextSession);
    setUser(response.user);
    setStatus('authenticated');
  }

  async function login(email: string, password: string) {
    const response = await authApi.login(email.trim(), password);
    await applyAuthResponse(response);
  }

  async function register(email: string, password: string) {
    const response = await authApi.register(email.trim(), password);
    await applyAuthResponse(response);
  }

  async function logout() {
    const currentSession = session;
    try {
      if (currentSession) {
        await authApi.logout(currentSession.accessToken, currentSession.refreshToken);
      }
    } finally {
      try {
        await authSessionStorage.clear();
      } catch {
        // Local state still needs to be cleared even if secure storage is unavailable.
      } finally {
        setSession(null);
        setUser(null);
        setStatus('anonymous');
      }
    }
  }

  async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    if (!session) throw new Error('Authentication is required');
    const result = await requestWithAuth<T>(path, session, init, async (nextSession) => {
      await authSessionStorage.save(nextSession);
      setSession(nextSession);
    });
    return result.data;
  }

  const value: AuthContextValue = {
    status,
    user,
    accessToken: session?.accessToken ?? null,
    login,
    register,
    logout,
    request,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
