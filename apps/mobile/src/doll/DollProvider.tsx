import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

import { createRemoteDollTransport } from '@/api/dollLight';
import { useOptionalAuth } from '@/auth/AuthContext';

import {
  deriveDollPresence,
  DOLL_PRESENCE_META,
  type DollMissReceipt,
  type DollPlaybackAuthorization,
  type DollPresenceMeta,
  type DollPresenceState,
  type DollSnapshot,
  type DollTransport,
  type DollTrueState,
} from './protocol';

const PLAYBACK_AUTH_TTL_MS = 5 * 60 * 1000;

/**
 * 本地/访客快照：对方固定失联（不冒充真实状态），我的状态本地可选预览。
 * doll-light-v5 票05 前 partnerPresence 写死 'miss'，现已删除。
 */
const INITIAL_LOCAL_SNAPSHOT: DollSnapshot = deriveDollPresence({
  myPresence: 'home',
  partnerPresence: 'lost',
  myState: 'home',
  myDnd: false,
  partnerEffective: 'lost',
  partnerDnd: false,
  partnerBound: false,
  bound: false,
  deviceLabel: null,
  pendingMiss: [],
  incomingMiss: null,
  lastMissReceipt: null,
  mode: 'local',
  degraded: false,
  device: {
    paired: false,
    online: false,
    batteryPercent: 0,
    brightnessPercent: 68,
    firmwareVersion: '',
    protocolVersion: '1.0.0',
  },
  activePlaybackAuth: null,
  lastWarmPatAt: null,
});

const TRUE_STATES: readonly string[] = ['home', 'out', 'presleep', 'sleep'];

/**
 * 本地 transport（访客/未登录/测试注入）：零后端请求。
 * initial 可覆盖 snapshot 字段（胶囊各态测试注入 partnerEffective 等），
 * 派生字段 partnerPresence/myPresence 统一由 deriveDollPresence 计算。
 */
export function createMockDollTransport(
  initial: Partial<DollSnapshot> = {},
): DollTransport {
  let state: DollSnapshot = deriveDollPresence({
    ...INITIAL_LOCAL_SNAPSHOT,
    ...initial,
    device: {
      ...INITIAL_LOCAL_SNAPSHOT.device,
      ...(initial.device ?? {}),
    },
  });
  const listeners = new Set<(s: DollSnapshot) => void>();
  const emit = () => {
    state = deriveDollPresence(state);
    for (const listener of listeners) listener(state);
    return { ...state, device: { ...state.device } };
  };

  const setDnd = async (enabled: boolean) => {
    // 关守夜回真状态（无真状态为 idle），不假装在家。
    state = { ...state, myDnd: enabled };
    return emit();
  };
  const sendMiss = async () => {
    // 本地预览：只播本地光效（页面处理），不发后端，receipt 为 null，
    // 且清掉旧回执，文案不串旧。
    state = { ...state, lastWarmPatAt: Date.now(), lastMissReceipt: null };
    return { snapshot: emit(), receipt: null };
  };

  return {
    async getSnapshot() {
      return emit();
    },
    async setMyPresence(nextPresence) {
      if (TRUE_STATES.includes(nextPresence)) {
        state = {
          ...state,
          myState: nextPresence as DollTrueState,
          myPresence: nextPresence,
        };
      } else if (nextPresence === 'dnd') {
        return setDnd(!state.myDnd);
      } else {
        // miss/lost/idle 本地预览态（兼容旧调用）。
        state = { ...state, myPresence: nextPresence };
      }
      return emit();
    },
    setDnd,
    sendMiss,
    async setBinding(bound) {
      state = {
        ...state,
        bound,
        device: { ...state.device, paired: bound, online: bound },
      };
      return emit();
    },
    async setBrightness(brightnessPercent) {
      const clamped = Math.max(10, Math.min(100, Math.round(brightnessPercent)));
      state = {
        ...state,
        device: { ...state.device, brightnessPercent: clamped },
      };
      return emit();
    },
    async sendPatWarmth() {
      return sendMiss();
    },
    async authorizeDollPlayback(capsuleId) {
      const auth: DollPlaybackAuthorization = {
        capsuleId,
        expiresAtMs: Date.now() + PLAYBACK_AUTH_TTL_MS,
      };
      state = { ...state, activePlaybackAuth: auth };
      emit();
      return auth;
    },
    async refresh() {
      return emit();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export interface DollContextValue {
  snapshot: DollSnapshot;
  partnerMeta: DollPresenceMeta;
  myMeta: DollPresenceMeta;
  syncing: boolean;
  setMyPresence: (state: DollPresenceState) => Promise<void>;
  setDnd: (enabled: boolean) => Promise<void>;
  setBrightness: (brightnessPercent: number) => Promise<void>;
  /** 发想念事件；远程返回 live/stored 回执，本地预览返回 null。 */
  sendMiss: () => Promise<DollMissReceipt | null>;
  /** 轻拍传暖与想念同一通道，同样返回回执。 */
  sendPatWarmth: () => Promise<DollMissReceipt | null>;
  setBinding: (bound: boolean, deviceLabel?: string) => Promise<void>;
  refresh: () => Promise<void>;
  authorizeDollPlayback: (capsuleId: string) => Promise<DollPlaybackAuthorization>;
}

const defaultContextValue: DollContextValue = {
  snapshot: INITIAL_LOCAL_SNAPSHOT,
  partnerMeta: DOLL_PRESENCE_META[INITIAL_LOCAL_SNAPSHOT.partnerPresence],
  myMeta: DOLL_PRESENCE_META[INITIAL_LOCAL_SNAPSHOT.myPresence],
  syncing: false,
  setMyPresence: async () => undefined,
  setDnd: async () => undefined,
  setBrightness: async () => undefined,
  sendMiss: async () => null,
  sendPatWarmth: async () => null,
  setBinding: async () => undefined,
  refresh: async () => undefined,
  authorizeDollPlayback: async (capsuleId) => ({
    capsuleId,
    expiresAtMs: Date.now() + PLAYBACK_AUTH_TTL_MS,
  }),
};

const DollContext = createContext<DollContextValue>(defaultContextValue);

export function DollProvider({
  children,
  transport,
}: PropsWithChildren<{ transport?: DollTransport }>) {
  const auth = useOptionalAuth();
  const isRemote =
    !transport &&
    auth?.status === 'authenticated' &&
    !auth.guestMode &&
    Boolean(auth.user && auth.accessToken);
  const authRequest = auth?.request;
  const authUserId = auth?.user?.id;
  const authToken = auth?.accessToken;
  // I12: token refresh must not rebuild the transport (snapshot flashback
  // to home/lost + lost dirty/pending miss). Transport reads latest token.
  const getAccessToken = auth?.getAccessToken;
  const [initialToken] = useState(authToken ?? null);
  const hasToken = Boolean(authToken);

  const activeTransport = useMemo<DollTransport>(() => {
    if (transport) return transport;
    if (isRemote && authRequest && authUserId && hasToken) {
      return createRemoteDollTransport({
        request: authRequest,
        accessToken: getAccessToken ?? (() => initialToken),
        userId: authUserId,
      });
    }
    // 访客/未登录：本地预览，零后端请求，对方固定失联。
    return createMockDollTransport();
  }, [transport, isRemote, authRequest, authUserId, hasToken, getAccessToken, initialToken]);

  const snapshotOwner = transport
    ? 'injected'
    : isRemote && authUserId
      ? `user:${authUserId}`
      : 'local';
  const [snapshotState, setSnapshotState] = useState<{
    owner: string;
    snapshot: DollSnapshot;
  }>({ owner: snapshotOwner, snapshot: INITIAL_LOCAL_SNAPSHOT });
  const [syncing, setSyncing] = useState(false);
  // I12: only an identity change (login/logout/user switch) voids the
  // snapshot; transport rebuilds for the same user keep the last snapshot.
  const snapshot =
    snapshotState.owner === snapshotOwner
      ? snapshotState.snapshot
      : INITIAL_LOCAL_SNAPSHOT;
  const setSnapshot = useCallback(
    (
      next:
        | DollSnapshot
        | ((prev: DollSnapshot) => DollSnapshot),
    ) => {
      setSnapshotState((prev) => {
        const base =
          prev.owner === snapshotOwner
            ? prev.snapshot
            : INITIAL_LOCAL_SNAPSHOT;
        return {
          owner: snapshotOwner,
          snapshot: typeof next === 'function' ? next(base) : next,
        };
      });
    },
    [snapshotOwner],
  );

  useEffect(() => {
    let active = true;
    const unsubscribe = activeTransport.subscribe?.((next) => {
      if (active) setSnapshot(next);
    });
    void activeTransport.getSnapshot().then((next) => {
      if (active) setSnapshot(next);
    });
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [activeTransport, setSnapshot]);

  const setMyPresence = useCallback(
    async (next: DollPresenceState) => {
      setSyncing(true);
      try {
        setSnapshot(await activeTransport.setMyPresence(next));
      } finally {
        setSyncing(false);
      }
    },
    [activeTransport, setSnapshot],
  );

  const setDnd = useCallback(
    async (enabled: boolean) => {
      if (activeTransport.setDnd) {
        setSnapshot(await activeTransport.setDnd(enabled));
      } else if (enabled) {
        setSnapshot(await activeTransport.setMyPresence('dnd'));
      }
      // 无 setDnd 的 transport 关守夜不写 home 冒充真状态，直接无操作。
    },
    [activeTransport, setSnapshot],
  );

  const setBrightness = useCallback(
    async (brightnessPercent: number) => {
      setSnapshot(await activeTransport.setBrightness(brightnessPercent));
    },
    [activeTransport, setSnapshot],
  );

  const sendMiss = useCallback(async () => {
    setSyncing(true);
    try {
      if (activeTransport.sendMiss) {
        const result = await activeTransport.sendMiss();
        setSnapshot(result.snapshot);
        return result.receipt;
      }
      const result = await activeTransport.sendPatWarmth();
      setSnapshot(result.snapshot);
      return result.receipt;
    } finally {
      setSyncing(false);
    }
  }, [activeTransport, setSnapshot]);

  const sendPatWarmth = useCallback(async () => {
    setSyncing(true);
    try {
      // 只认本次 receipt，失败/降级为 null，不读 lastMissReceipt 串旧。
      const result = await activeTransport.sendPatWarmth();
      setSnapshot(result.snapshot);
      return result.receipt;
    } finally {
      setSyncing(false);
    }
  }, [activeTransport, setSnapshot]);

  const setBinding = useCallback(
    async (bound: boolean, deviceLabel?: string) => {
      if (activeTransport.setBinding) {
        setSnapshot(await activeTransport.setBinding(bound, deviceLabel));
      }
    },
    [activeTransport, setSnapshot],
  );

  const refresh = useCallback(async () => {
    if (activeTransport.refresh) {
      setSnapshot(await activeTransport.refresh());
    }
  }, [activeTransport, setSnapshot]);

  const authorizeDollPlayback = useCallback(
    async (capsuleId: string) => {
      const authResult = await activeTransport.authorizeDollPlayback(capsuleId);
      setSnapshot((prev) => ({ ...prev, activePlaybackAuth: authResult }));
      return authResult;
    },
    [activeTransport, setSnapshot],
  );

  const value = useMemo<DollContextValue>(
    () => ({
      snapshot,
      partnerMeta: DOLL_PRESENCE_META[snapshot.partnerPresence],
      myMeta: DOLL_PRESENCE_META[snapshot.myPresence],
      syncing,
      setMyPresence,
      setDnd,
      setBrightness,
      sendMiss,
      sendPatWarmth,
      setBinding,
      refresh,
      authorizeDollPlayback,
    }),
    [
      snapshot,
      syncing,
      setMyPresence,
      setDnd,
      setBrightness,
      sendMiss,
      sendPatWarmth,
      setBinding,
      refresh,
      authorizeDollPlayback,
    ],
  );

  return <DollContext.Provider value={value}>{children}</DollContext.Provider>;
}

export function useDoll(): DollContextValue {
  return useContext(DollContext);
}
