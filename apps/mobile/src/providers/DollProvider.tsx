import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';
import { getConfiguredAuthClient } from '../auth/authClient';
import { DOLL_LIGHT_KIND, clampBrightnessPercent } from '../state/dollLight';
import {
  parseDollLightRows,
  syncDollLightConfirmed,
  type DollLightSnapshot,
  type DollLightSyncOutcome,
} from '../state/dollLightSync';
import type { DollLightState } from '../theme/tokens';
import { useAuth } from './AuthProvider';

export interface DollContextValue {
  myState: DollLightState;
  partnerState: DollLightState;
  /** False until a real partner-state source reports; home shows 待同步 meanwhile. */
  partnerStateKnown: boolean;
  partnerDndEnabled: boolean;
  dndEnabled: boolean;
  /** 守夜中寄存的想念：关守夜后由灯语页补呈现一次双脉。 */
  missPending: boolean;
  brightnessPercent: number;
  /** Last sync failure, for visible notice; null when the last sync settled fine. */
  syncError: string | null;
  setMyState: (state: DollLightState) => Promise<DollLightSyncOutcome>;
  setPartnerState: (state: DollLightState, dndEnabled?: boolean) => void;
  setDndEnabled: (enabled: boolean) => Promise<DollLightSyncOutcome>;
  setMissPending: (pending: boolean) => void;
  /** Local slider preview; call commitBrightness on gesture end to sync. */
  setBrightnessPercent: (percent: number) => void;
  commitBrightnessPercent: (percent: number, previousPercent?: number) => Promise<DollLightSyncOutcome>;
  /** Send the miss event; underlying true state is preserved server-side. */
  sendMiss: () => Promise<DollLightSyncOutcome>;
  /** Re-pull own + partner state from the server (home focus / foreground). */
  refreshDollLight: () => Promise<void>;
}

const DollContext = createContext<DollContextValue | null>(null);

export interface DollProviderProps {
  children: ReactNode;
}

const DEFAULT_SNAPSHOT: DollLightSnapshot = {
  myState: 'idle',
  dndEnabled: false,
  brightnessPercent: 80,
};

export function DollProvider({ children }: DollProviderProps) {
  const { user, couple, tier, guestSandbox } = useAuth();
  const [snapshot, setSnapshot] = useState<DollLightSnapshot>(DEFAULT_SNAPSHOT);
  const [partnerState, setPartnerStateRaw] = useState<DollLightState>('lost');
  const [partnerStateKnown, setPartnerStateKnown] = useState(false);
  const [partnerDndEnabled, setPartnerDndEnabled] = useState(false);
  const [missPending, setMissPending] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [sandboxTick, setSandboxTick] = useState(0);
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const identityRef = useRef<string | null>(null);
  const identity = tier === 'paired' && user?.id ? `${user.id}:${couple?.id ?? ''}` : null;
  identityRef.current = identity;

  const postDollLight = useCallback(async (body: unknown) => {
    const authClient = getConfiguredAuthClient();
    if (!authClient) throw new Error('api not configured');
    return authClient.apiClient.request({ method: 'POST', path: '/api/v1/doll/light', body });
  }, []);

  const syncSnapshot = useCallback(
    async (
      next: DollLightSnapshot,
      previousOverride?: DollLightSnapshot,
    ): Promise<DollLightSyncOutcome> => {
      const previous = previousOverride ?? snapshotRef.current;
      const outcome = await syncDollLightConfirmed({
        tier,
        previous,
        next,
        apply: (s) => {
          const { eventState: _event, ...rest } = s;
          setSnapshot(rest);
        },
        post: postDollLight,
      });
      setSyncError(outcome.status === 'failed' ? outcome.message : null);
      return outcome;
    },
    [tier, postDollLight],
  );

  const refreshDollLight = useCallback(async () => {
    if (tier !== 'paired' || !user?.id) return;
    const authClient = getConfiguredAuthClient();
    if (!authClient) return;
    const forIdentity = identityRef.current;
    try {
      const data = await authClient.apiClient.request<{
        lights?: Array<Record<string, unknown>>;
      }>({ method: 'GET', path: '/api/v1/doll/light' });
      // Account/couple changed while in flight: never apply stale rows.
      if (identityRef.current !== forIdentity) return;
      const { mine, partner } = parseDollLightRows(data?.lights ?? [], user.id);
      if (mine) setSnapshot(mine);
      if (partner) {
        setPartnerStateRaw(partner.state);
        setPartnerDndEnabled(partner.dndEnabled);
        setPartnerStateKnown(true);
      }
    } catch {
      // Refresh is a fallback; WS events remain the realtime path. Keep the
      // last known state instead of flashing 待同步 on a transient failure.
    }
  }, [tier, user?.id]);

  // Reset on account change (no cross-account leak), then restore from server.
  useEffect(() => {
    setSnapshot(DEFAULT_SNAPSHOT);
    setPartnerStateRaw('lost');
    setPartnerStateKnown(false);
    setPartnerDndEnabled(false);
    setMissPending(false);
    setSyncError(null);
    if (identity) void refreshDollLight();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [identity]);

  // Foreground fallback refresh (same口径 as status cards, no polling).
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') void refreshDollLight();
    });
    return () => sub.remove();
  }, [refreshDollLight]);

  const setMyState = useCallback(
    async (next: DollLightState): Promise<DollLightSyncOutcome> => {
      // 只有真状态可写：想念是事件、失联/待配对是系统态、守夜是覆盖开关。
      if (DOLL_LIGHT_KIND[next] !== 'state') return { status: 'local' };
      if (tier === 'guest') {
        guestSandbox.setDollState(next);
        setSandboxTick((t) => t + 1);
        return { status: 'local' };
      }
      return syncSnapshot({ ...snapshotRef.current, myState: next });
    },
    [tier, guestSandbox, syncSnapshot],
  );

  const setDndEnabled = useCallback(
    async (enabled: boolean): Promise<DollLightSyncOutcome> => {
      if (tier === 'guest') {
        setSnapshot((s) => ({ ...s, dndEnabled: enabled }));
        return { status: 'local' };
      }
      return syncSnapshot({ ...snapshotRef.current, dndEnabled: enabled });
    },
    [tier, syncSnapshot],
  );

  const setBrightnessPercent = useCallback((percent: number) => {
    setSnapshot((s) => ({ ...s, brightnessPercent: clampBrightnessPercent(percent) }));
  }, []);

  const commitBrightnessPercent = useCallback(
    async (percent: number, previousPercent?: number): Promise<DollLightSyncOutcome> => {
      const next = { ...snapshotRef.current, brightnessPercent: clampBrightnessPercent(percent) };
      if (tier === 'guest') {
        setSnapshot(next);
        return { status: 'local' };
      }
      const previous =
        previousPercent === undefined
          ? undefined
          : { ...next, brightnessPercent: clampBrightnessPercent(previousPercent) };
      return syncSnapshot(next, previous);
    },
    [tier, syncSnapshot],
  );

  const sendMiss = useCallback(async (): Promise<DollLightSyncOutcome> => {
    if (tier !== 'paired') return { status: 'local' };
    return syncSnapshot({ ...snapshotRef.current, eventState: 'miss' });
  }, [tier, syncSnapshot]);

  const setPartnerState = useCallback((next: DollLightState, dndEnabled = false) => {
    setPartnerStateRaw(next);
    setPartnerDndEnabled(dndEnabled);
    setPartnerStateKnown(true);
  }, []);

  const effectiveMyState = useMemo(
    () => (tier === 'guest' ? guestSandbox.getSnapshot().dollState : snapshot.myState),
    [tier, guestSandbox, snapshot.myState, sandboxTick],
  );
  const effectivePartnerState: DollLightState =
    tier === 'paired' && partnerStateKnown ? partnerState : 'idle';

  const value = useMemo<DollContextValue>(
    () => ({
      myState: effectiveMyState,
      partnerState: effectivePartnerState,
      partnerStateKnown: tier === 'paired' && partnerStateKnown,
      partnerDndEnabled: tier === 'paired' && partnerDndEnabled,
      dndEnabled: snapshot.dndEnabled,
      missPending,
      brightnessPercent: snapshot.brightnessPercent,
      syncError,
      setMyState,
      setPartnerState,
      setDndEnabled,
      setMissPending,
      setBrightnessPercent,
      commitBrightnessPercent,
      sendMiss,
      refreshDollLight,
    }),
    [
      effectiveMyState,
      effectivePartnerState,
      tier,
      partnerStateKnown,
      partnerDndEnabled,
      snapshot.dndEnabled,
      snapshot.brightnessPercent,
      missPending,
      syncError,
      setMyState,
      setPartnerState,
      setDndEnabled,
      setBrightnessPercent,
      commitBrightnessPercent,
      sendMiss,
      refreshDollLight,
    ],
  );

  return <DollContext.Provider value={value}>{children}</DollContext.Provider>;
}

export function useDoll(): DollContextValue {
  const ctx = useContext(DollContext);
  if (!ctx) {
    throw new Error('useDoll must be used inside DollProvider');
  }
  return ctx;
}
