import { createContext, PropsWithChildren, useContext, useEffect, useState } from 'react';

import {
  bindCouple,
  Couple,
  CoupleInvitation,
  createCoupleInvitation,
  getActiveCoupleInvitation,
  getCurrentCouple,
} from '@/api/couples';
import { useAuth } from '@/auth/AuthContext';
import { AuthApiError } from '@/auth/authClient';

export type CoupleStatus = 'loading' | 'unpaired' | 'paired' | 'error';

interface CoupleContextValue {
  status: CoupleStatus;
  couple: Couple | null;
  invitation: CoupleInvitation | null;
  error: string | null;
  refresh: () => void;
  createInvitation: () => Promise<CoupleInvitation>;
  redeemInvitation: (code: string) => Promise<Couple>;
}

const CoupleContext = createContext<CoupleContextValue | null>(null);

export function CoupleProvider({ children }: PropsWithChildren) {
  const { status: authStatus, request } = useAuth();
  const [status, setStatus] = useState<CoupleStatus>('loading');
  const [couple, setCouple] = useState<Couple | null>(null);
  const [invitation, setInvitation] = useState<CoupleInvitation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshVersion, setRefreshVersion] = useState(0);

  useEffect(() => {
    if (authStatus !== 'authenticated') return;
    let isCurrent = true;

    void (async () => {
      try {
        const current = await getCurrentCouple(request);
        if (!isCurrent) return;
        setCouple(current);
        setStatus('paired');
        setError(null);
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
          try {
            const activeInvitation = await getActiveCoupleInvitation(request);
            if (isCurrent) setInvitation(activeInvitation);
          } catch {
            // An unpaired user may not have created an invitation yet.
          }
          return;
        }
        setStatus('error');
        setError('暂时无法确认配对状态，请检查网络后重试。');
      }
    })();

    return () => {
      isCurrent = false;
    };
  }, [authStatus, refreshVersion, request]);

  useEffect(() => {
    if (authStatus !== 'authenticated' || status !== 'unpaired') return;
    const timer = setInterval(() => {
      void getCurrentCouple(request)
        .then((current) => {
          setCouple(current);
          setStatus('paired');
          setError(null);
        })
        .catch(() => {
          // Keep the current unpaired screen during a transient polling failure.
        });
    }, 5000);
    return () => clearInterval(timer);
  }, [authStatus, request, status]);

  useEffect(() => {
    if (authStatus !== 'authenticated' || status !== 'paired') return;
    const timer = setInterval(() => {
      void getCurrentCouple(request)
        .then((current) => {
          setCouple((previous) =>
            previous && JSON.stringify(previous) === JSON.stringify(current)
              ? previous
              : current,
          );
          setError((previous) => (previous === null ? previous : null));
        })
        .catch(() => {
          // Keep the last known partner profile during transient failures.
        });
    }, 15_000);
    return () => clearInterval(timer);
  }, [authStatus, request, status]);

  async function createInvitation() {
    const created = await createCoupleInvitation(request);
    setInvitation(created);
    return created;
  }

  async function redeemInvitation(code: string) {
    const paired = await bindCouple(request, code);
    setCouple(paired);
    setInvitation(null);
    setStatus('paired');
    setError(null);
    return paired;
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
    refresh,
    createInvitation,
    redeemInvitation,
  };

  return <CoupleContext.Provider value={value}>{children}</CoupleContext.Provider>;
}

export function useCouple() {
  const context = useContext(CoupleContext);
  if (!context) throw new Error('useCouple must be used inside CoupleProvider');
  return context;
}
