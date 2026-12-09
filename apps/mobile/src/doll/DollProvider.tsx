import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

import {
  DOLL_PRESENCE_META,
  type DollPlaybackAuthorization,
  type DollPresenceMeta,
  type DollPresenceState,
  type DollSnapshot,
  type DollTransport,
} from './protocol';

const PLAYBACK_AUTH_TTL_MS = 5 * 60 * 1000;

const INITIAL_MOCK_SNAPSHOT: DollSnapshot = {
  myPresence: 'home',
  partnerPresence: 'miss',
  device: {
    paired: true,
    online: true,
    batteryPercent: 86,
    brightnessPercent: 68,
    firmwareVersion: 'fw-mock-0.1.0',
    protocolVersion: '1.0.0',
  },
  activePlaybackAuth: null,
  lastWarmPatAt: null,
};

export function createMockDollTransport(
  initial: Partial<DollSnapshot> = {},
): DollTransport {
  let state: DollSnapshot = {
    ...INITIAL_MOCK_SNAPSHOT,
    ...initial,
    device: {
      ...INITIAL_MOCK_SNAPSHOT.device,
      ...(initial.device ?? {}),
    },
  };

  return {
    async getSnapshot() {
      return { ...state, device: { ...state.device } };
    },
    async setMyPresence(nextPresence) {
      state = { ...state, myPresence: nextPresence };
      return { ...state, device: { ...state.device } };
    },
    async setBrightness(brightnessPercent) {
      const clamped = Math.max(10, Math.min(100, Math.round(brightnessPercent)));
      state = {
        ...state,
        device: { ...state.device, brightnessPercent: clamped },
      };
      return { ...state, device: { ...state.device } };
    },
    async sendPatWarmth() {
      state = { ...state, lastWarmPatAt: Date.now() };
      return { ...state, device: { ...state.device } };
    },
    async authorizeDollPlayback(capsuleId) {
      const auth: DollPlaybackAuthorization = {
        capsuleId,
        expiresAtMs: Date.now() + PLAYBACK_AUTH_TTL_MS,
      };
      state = { ...state, activePlaybackAuth: auth };
      return auth;
    },
  };
}

export interface DollContextValue {
  snapshot: DollSnapshot;
  partnerMeta: DollPresenceMeta;
  myMeta: DollPresenceMeta;
  syncing: boolean;
  setMyPresence: (state: DollPresenceState) => Promise<void>;
  setBrightness: (brightnessPercent: number) => Promise<void>;
  sendPatWarmth: () => Promise<void>;
  authorizeDollPlayback: (capsuleId: string) => Promise<DollPlaybackAuthorization>;
}

const defaultContextValue: DollContextValue = {
  snapshot: INITIAL_MOCK_SNAPSHOT,
  partnerMeta: DOLL_PRESENCE_META[INITIAL_MOCK_SNAPSHOT.partnerPresence],
  myMeta: DOLL_PRESENCE_META[INITIAL_MOCK_SNAPSHOT.myPresence],
  syncing: false,
  setMyPresence: async () => undefined,
  setBrightness: async () => undefined,
  sendPatWarmth: async () => undefined,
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
  const defaultTransport = useMemo(() => createMockDollTransport(), []);
  const activeTransport = transport ?? defaultTransport;

  const [snapshot, setSnapshot] = useState<DollSnapshot>(INITIAL_MOCK_SNAPSHOT);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    let active = true;
    void activeTransport.getSnapshot().then((next) => {
      if (active) setSnapshot(next);
    });
    return () => {
      active = false;
    };
  }, [activeTransport]);

  const setMyPresence = useCallback(
    async (next: DollPresenceState) => {
      setSyncing(true);
      try {
        const updated = await activeTransport.setMyPresence(next);
        setSnapshot(updated);
      } finally {
        setSyncing(false);
      }
    },
    [activeTransport],
  );

  const setBrightness = useCallback(
    async (brightnessPercent: number) => {
      const updated = await activeTransport.setBrightness(brightnessPercent);
      setSnapshot(updated);
    },
    [activeTransport],
  );

  const sendPatWarmth = useCallback(async () => {
    setSyncing(true);
    try {
      const updated = await activeTransport.sendPatWarmth();
      setSnapshot(updated);
    } finally {
      setSyncing(false);
    }
  }, [activeTransport]);

  const authorizeDollPlayback = useCallback(
    async (capsuleId: string) => {
      const auth = await activeTransport.authorizeDollPlayback(capsuleId);
      setSnapshot((prev) => ({ ...prev, activePlaybackAuth: auth }));
      return auth;
    },
    [activeTransport],
  );

  const value = useMemo<DollContextValue>(
    () => ({
      snapshot,
      partnerMeta: DOLL_PRESENCE_META[snapshot.partnerPresence],
      myMeta: DOLL_PRESENCE_META[snapshot.myPresence],
      syncing,
      setMyPresence,
      setBrightness,
      sendPatWarmth,
      authorizeDollPlayback,
    }),
    [snapshot, syncing, setMyPresence, setBrightness, sendPatWarmth, authorizeDollPlayback],
  );

  return <DollContext.Provider value={value}>{children}</DollContext.Provider>;
}

export function useDoll(): DollContextValue {
  return useContext(DollContext);
}
