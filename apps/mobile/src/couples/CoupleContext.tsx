import { createContext, PropsWithChildren, useContext, useEffect, useState } from 'react';

import {
  bindCouple,
  Couple,
  CoupleInvitation,
  createCoupleInvitation,
  getActiveCoupleInvitation,
  getCurrentCouple,
  unlinkCurrentCouple,
} from '@/api/couples';
import { useAuth } from '@/auth/AuthContext';
import { authSessionStorage } from '@/auth/tokenStorage';
import { resolveOfflineCouple } from './offlineCouple';
import { AuthApiError } from '@/auth/authClient';
import { createPoller } from '@/utils/polling';
import { preserveStableSignedUrl } from '@/utils/stableSignedUrl';

export type CoupleStatus = 'loading' | 'unpaired' | 'paired' | 'error';

interface CoupleContextValue {
  status: CoupleStatus;
  couple: Couple | null;
  invitation: CoupleInvitation | null;
  error: string | null;
  skippedPairing: boolean;
  skipPairing: () => void;
  refresh: () => void;
  createInvitation: () => Promise<CoupleInvitation>;
  redeemInvitation: (code: string) => Promise<Couple>;
  unlinkCouple: () => Promise<void>;
}

const CoupleContext = createContext<CoupleContextValue | null>(null);

function mergeStableCouple(previous: Couple | null, current: Couple): Couple {
  const stabilized: Couple = {
    ...current,
    partner: {
      ...current.partner,
      avatar_url: preserveStableSignedUrl(
        previous?.partner.avatar_url,
        current.partner.avatar_url,
      ),
    },
  };
  if (previous && JSON.stringify(previous) === JSON.stringify(stabilized)) {
    return previous;
  }
  return stabilized;
}

export function CoupleProvider({ children }: PropsWithChildren) {
  const { status: authStatus, request, user } = useAuth();
  const userId = user?.id ?? null;
  const [status, setStatus] = useState<CoupleStatus>(() =>
    authStatus === 'anonymous' ? 'unpaired' : 'loading',
  );
  const [couple, setCouple] = useState<Couple | null>(null);
  const [invitation, setInvitation] = useState<CoupleInvitation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [skippedPairing, setSkippedPairing] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [trackedAuthStatus, setTrackedAuthStatus] = useState(authStatus);

  if (authStatus !== trackedAuthStatus) {
    setTrackedAuthStatus(authStatus);
    if (authStatus !== 'authenticated') {
      setCouple(null);
      setInvitation(null);
      setError(null);
      setSkippedPairing(false);
      setStatus(authStatus === 'anonymous' ? 'unpaired' : 'loading');
    } else {
      setStatus('loading');
    }
  }

  useEffect(() => {
    if (authStatus !== 'authenticated') {
      return;
    }
    let isCurrent = true;

    void (async () => {
      try {
        const current = await getCurrentCouple(request);
        if (!isCurrent) return;
        setCouple((previous) => mergeStableCouple(previous, current));
        setStatus('paired');
        setSkippedPairing(false);
        setError(null);
        if (userId) {
          void authSessionStorage.saveCoupleCache({ userId, couple: current });
        }
      } catch (loadError) {
        if (!isCurrent) return;
        if (
          loadError instanceof AuthApiError &&
          loadError.status === 404 &&
          loadError.code === 'couple_not_found'
        ) {
          setCouple(null);
          setStatus('unpaired');
          setError(null);
          void authSessionStorage.saveCoupleCache(null);
          try {
            const activeInvitation = await getActiveCoupleInvitation(request);
            if (isCurrent) setInvitation(activeInvitation);
          } catch {
            // An unpaired user may not have created an invitation yet.
          }
          return;
        }
        // I18: offline cold start — a previously paired user enters
        // directly with the cached couple instead of the pairing page.
        const cached = resolveOfflineCouple(
          await authSessionStorage.loadCoupleCache().catch(() => null),
          userId,
        );
        if (!isCurrent) return;
        if (cached) {
          setCouple((previous) => mergeStableCouple(previous, cached));
          setStatus('paired');
          setSkippedPairing(false);
          setError('当前离线，显示的是上次同步的配对状态。');
          return;
        }
        setStatus('error');
        setError('暂时无法确认配对状态，请检查网络后重试。');
      }
    })();

    return () => {
      isCurrent = false;
    };
  }, [authStatus, refreshVersion, request, userId]);

  useEffect(() => {
    if (authStatus !== 'authenticated' || status !== 'unpaired') return;
    const poller = createPoller(
      async () => {
        try {
          const current = await getCurrentCouple(request);
          setCouple((previous) => mergeStableCouple(previous, current));
          setStatus('paired');
          setSkippedPairing(false);
          setError(null);
        } catch {
          // Keep the current unpaired screen during a transient polling failure.
        }
      },
      5000,
      { runImmediately: false },
    );
    poller.start();
    return () => poller.stop();
  }, [authStatus, request, status]);

  useEffect(() => {
    if (authStatus !== 'authenticated' || status !== 'paired') return;
    const poller = createPoller(
      async () => {
        try {
          const current = await getCurrentCouple(request);
          setCouple((previous) => mergeStableCouple(previous, current));
          setError((previous) => (previous === null ? previous : null));
        } catch {
          // Keep the last known partner profile during transient failures.
        }
      },
      15_000,
      { runImmediately: false },
    );
    poller.start();
    return () => poller.stop();
  }, [authStatus, request, status]);

  async function createInvitation() {
    const created = await createCoupleInvitation(request);
    setInvitation(created);
    return created;
  }

  async function redeemInvitation(code: string) {
    const paired = await bindCouple(request, code);
    if (userId) {
      void authSessionStorage.saveCoupleCache({ userId, couple: paired });
    }
    setCouple((previous) => mergeStableCouple(previous, paired));
    setInvitation(null);
    setStatus('paired');
    setSkippedPairing(false);
    setError(null);
    return paired;
  }

  function skipPairing() {
    setSkippedPairing(true);
  }

  async function unlinkCouple() {
    await unlinkCurrentCouple(request);
    void authSessionStorage.saveCoupleCache(null);
    setCouple(null);
    setInvitation(null);
    setStatus('unpaired');
    setSkippedPairing(true);
    setError(null);
  }

  function refresh() {
    setStatus('loading');
    setError(null);
    setRefreshVersion((current) => current + 1);
  }

  const value: CoupleContextValue = {
    status,
    couple,
    invitation,
    error,
    skippedPairing,
    skipPairing,
    refresh,
    createInvitation,
    redeemInvitation,
    unlinkCouple,
  };

  return <CoupleContext.Provider value={value}>{children}</CoupleContext.Provider>;
}

export function useCouple() {
  const context = useContext(CoupleContext);
  if (!context) throw new Error('useCouple must be used inside CoupleProvider');
  return context;
}
