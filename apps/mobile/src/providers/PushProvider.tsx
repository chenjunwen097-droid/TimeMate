import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';
import { useRouter } from 'expo-router';

import { getConfiguredAuthClient } from '../auth/authClient';
import { addPushOpenedListener } from '../push/jpushBridge';
import { parsePushRoute } from '../push/pushClient';
import {
  startPushRegistrationRetry,
  type PushRegistrationRetryHandle,
  type PushStatus,
} from '../push/pushRegistration';
import { useAuth } from './AuthProvider';

export interface PushContextValue {
  registrationId: string | null;
  setRegistrationId: (id: string | null) => void;
  /** Honest registration state for the profile page; never silent. */
  pushStatus: PushStatus;
  /** Reuse the current session's registration and backoff, only after a retryable failure. */
  retryNow?: () => void;
}

const PushContext = createContext<PushContextValue | null>(null);

export interface PushProviderProps {
  children: ReactNode;
}

export function PushProvider({ children }: PushProviderProps) {
  const [registrationId, setRegistrationId] = useState<string | null>(null);
  const [pushStatus, setPushStatus] = useState<PushStatus>({ kind: 'idle' });
  const { user } = useAuth();
  const router = useRouter();
  const retryHandleRef = useRef<PushRegistrationRetryHandle | null>(null);

  // Login (or cold-start restore) -> report this phone's JPush
  // registration_id with backoff retry (the id is generated async after
  // SDK init, so a single read often yields empty) plus a foreground
  // retry; only backend confirmation settles as registered. Logout or
  // account switch cancels retries and detaches best-effort (backend
  // ownership transfer on the next login is the backstop).
  useEffect(() => {
    const apiClient = getConfiguredAuthClient()?.apiClient;
    retryHandleRef.current?.cancel();
    retryHandleRef.current = null;
    if (!user) {
      setRegistrationId(null);
      setPushStatus({ kind: 'idle' });
      // No unbind here: by the time user is null the tokens are already
      // cleared, so an authenticated unbind would always fail. signOut
      // detaches before clearing, and the server detaches on logout.
      return;
    }
    if (!apiClient) return;
    const handle = startPushRegistrationRetry(apiClient, {
      onStatus: setPushStatus,
      onRegistered: setRegistrationId,
    });
    retryHandleRef.current = handle;
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') handle.retryNow();
    });
    return () => {
      sub.remove();
      handle.cancel();
      if (retryHandleRef.current === handle) retryHandleRef.current = null;
    };
  }, [user?.id]);

  // Notification tap -> whitelisted in-app route only.
  useEffect(() => {
    const unsubscribe = addPushOpenedListener((extras) => {
      const route = parsePushRoute(extras);
      if (route) router.push(route as never);
    });
    return () => unsubscribe?.();
  }, [router]);

  const value = useMemo(
    () => ({
      registrationId,
      setRegistrationId,
      pushStatus,
      retryNow: pushStatus.kind === 'failed' && pushStatus.reason !== 'unsupported-platform'
        ? () => retryHandleRef.current?.retryNow()
        : undefined,
    }),
    [registrationId, pushStatus],
  );
  return <PushContext.Provider value={value}>{children}</PushContext.Provider>;
}

export function usePush(): PushContextValue {
  const ctx = useContext(PushContext);
  if (!ctx) {
    throw new Error('usePush must be used inside PushProvider');
  }
  return ctx;
}
