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
import { getApiBaseUrl } from '../transport/apiBaseUrl';
import { getConfiguredAuthClient } from '../auth/authClient';
import type { RoomAtmosphere } from '../contracts/api';
import {
  DarkroomStageTimeoutError,
  darkroomPrintFailureMessage,
  withDarkroomStageTimeout,
  type DarkroomPrintStage,
} from '../room/darkroomPrintErrors';
import { ROOM_ATMOSPHERE_ORDER } from '../room/roomConfig';
import {
  POLAROID_NOTE_MAX_CHARS,
  applyRoomRealtimeEvent,
  buildRoomPrintPayload,
  createDemoRoomPrints,
  createInitialRoomSnapshot,
  getFreshSignedUrl,
  imageExtensionForUpload,
  normalizeDarkroomSourceId,
  planPhotoWallAdd,
  printFingerprint,
  printPhotoNeedsResign,
  reconcilePrints,
  removePhotoWallPrint,
  signedUrlCacheEntry,
  validateDarkroomCommit,
  type PlanPhotoWallAddInput,
  type PlanPhotoWallAddResult,
  type RoomPrintDto,
  type RoomSnapshot,
  type SignedUrlCacheEntry,
} from '../state/room';
import type { DollLightState } from '../theme/tokens';
import { unixSecondsToIso } from '../transport/contract';
import {
  createWebSocketRealtimeClient,
  httpBaseUrlToWsLiveUrl,
  type RealtimeClient,
} from '../transport/realtimeClient';
import { createSecureTokenStorage } from '../transport/secureTokenStorage';
import { useAuth } from './AuthProvider';
import { useCouple } from './CoupleProvider';
import { useDoll } from './DollProvider';
import { mapServerDollState } from '../state/dollLightSync';
import { useGlobalRealtime } from './GlobalRealtimeProvider';

const MAX_PRINT_IMAGE_BYTES = 10 * 1024 * 1024;

function mapRoomPhotoRow(row: Record<string, unknown>, coupleId: string): RoomPrintDto | null {
  const slotIndex = Number(row.wall_slot_index ?? row.slot_index ?? row.slotIndex);
  if (!Number.isInteger(slotIndex) || slotIndex < 1 || slotIndex > 30) return null;
  const createdRaw = row.created_at ?? row.createdAt;
  const createdAt =
    typeof createdRaw === 'number'
      ? (unixSecondsToIso(createdRaw) ?? new Date().toISOString())
      : typeof createdRaw === 'string'
        ? createdRaw
        : new Date().toISOString();
  const sourceTypeRaw = String(row.source_type ?? row.sourceType ?? 'upload');
  const sourceType: RoomPrintDto['sourceType'] =
    sourceTypeRaw === 'status_card' || sourceTypeRaw === 'memory' ? sourceTypeRaw : 'upload';
  return {
    id: typeof row.id === 'string' ? row.id : `${coupleId}:${slotIndex}`,
    slotIndex,
    sourceType,
    sourceId: normalizeDarkroomSourceId(
      typeof row.source_id === 'string' ? row.source_id : null,
    ),
    photoUrl: null,
    thumbnailWidth: 512,
    thumbnailHeight: 384,
    note: typeof row.note === 'string' ? row.note : '',
    authorId: String(row.author_id ?? row.authorId ?? ''),
    createdAt,
  };
}

function errorStatus(err: unknown): number | null {
  if (err && typeof err === 'object' && 'status' in err) {
    const status = (err as { status?: unknown }).status;
    return typeof status === 'number' ? status : null;
  }
  return null;
}

export type AddDarkroomPrintResult =
  | PlanPhotoWallAddResult
  | { status: 'failed'; message: string };

export interface RoomContextValue {
  snapshot: RoomSnapshot;
  selfInRoom: boolean;
  warmPulseToken: number;
  enterRoom: () => void;
  leaveRoom: () => void;
  setAtmosphere: (atmosphere: RoomAtmosphere) => Promise<boolean>;
  triggerWarmLamp: () => Promise<boolean>;
  addDarkroomPrint: (
    input: Omit<PlanPhotoWallAddInput, 'authorId' | 'id'>,
  ) => Promise<AddDarkroomPrintResult>;
  removeWallPrint: (slotIndex: number) => Promise<RoomPrintDto | null>;
  updatePrintNote: (slotIndex: number, note: string) => Promise<boolean>;
  /** Force a fresh signed URL for a slot whose texture failed to load. */
  refreshPrintPhotoUrl: (slotIndex: number) => void;
  /**
   * Re-sign a slot only when its URL is missing or past the safe window.
   * Surfaces opened long after entering the room (notes list, polaroid
   * detail) call this so they never mount an <Image> with a dead URL.
   */
  ensurePrintPhotoUrlFresh: (slotIndex: number) => void;
}

const RoomContext = createContext<RoomContextValue | null>(null);

export interface RoomProviderProps {
  children: ReactNode;
}

export function RoomProvider({ children }: RoomProviderProps) {
  const { user, tier } = useAuth();
  const { couple, isPaired } = useCouple();
  const { setPartnerState } = useDoll();
  const { subscribe } = useGlobalRealtime();

  const authClient = getConfiguredAuthClient();
  const liveEnabled = Boolean(authClient && tier === 'paired' && isPaired && couple);

  const [snapshot, setSnapshotState] = useState<RoomSnapshot>(() =>
    createInitialRoomSnapshot({
      atmosphere: 'warm_lamp',
      prints: createDemoRoomPrints(),
    }),
  );
  const snapshotRef = useRef(snapshot);
  const setSnapshot = useCallback(
    (next: RoomSnapshot | ((prev: RoomSnapshot) => RoomSnapshot)) => {
      const resolved =
        typeof next === 'function'
          ? (next as (prev: RoomSnapshot) => RoomSnapshot)(snapshotRef.current)
          : next;
      snapshotRef.current = resolved;
      setSnapshotState(resolved);
    },
    [],
  );
  const [selfInRoom, setSelfInRoom] = useState(false);
  const [warmPulseToken, setWarmPulseToken] = useState(0);

  // In-flight local state that a server refresh must never erase.
  const pendingPrintsRef = useRef<Map<number, RoomPrintDto>>(new Map());
  const confirmedPrintsRef = useRef<Map<number, RoomPrintDto>>(new Map());
  const pendingRemovalsRef = useRef<Set<number>>(new Set());
  const photoUrlCacheRef = useRef<Map<number, SignedUrlCacheEntry>>(new Map());
  const refreshGenerationRef = useRef(0);
  const refreshInFlightRef = useRef<Promise<void> | null>(null);
  const photoRetryAtRef = useRef<Map<number, number>>(new Map());

  const resolvePrintPhotoUrl = useCallback(
    async (slotIndex: number, force = false) => {
      if (!liveEnabled || !authClient) return;
      const print = snapshotRef.current.prints.find((p) => p.slotIndex === slotIndex);
      if (!print) return;
      const fingerprint = printFingerprint(print);
      if (!force) {
        const fresh = getFreshSignedUrl(
          photoUrlCacheRef.current,
          slotIndex,
          fingerprint,
          Date.now(),
        );
        if (fresh) {
          if (print.photoUrl !== fresh) {
            setSnapshot((prev) => ({
              ...prev,
              prints: prev.prints.map((p) =>
                p.slotIndex === slotIndex ? { ...p, photoUrl: fresh } : p,
              ),
            }));
          }
          return;
        }
      }
      try {
        const res = await authClient.apiClient.request<{ url?: string }>({
          method: 'POST',
          path: '/api/v1/media/presign',
          body: { wall_slot_index: slotIndex },
        });
        const signedUrl = typeof res?.url === 'string' && res.url.trim() ? res.url.trim() : null;
        if (!signedUrl) return;
        // The slot may have been reused while signing; only apply the URL
        // if the same print still occupies it.
        const current = snapshotRef.current.prints.find((p) => p.slotIndex === slotIndex);
        if (!current || printFingerprint(current) !== fingerprint) return;
        photoUrlCacheRef.current.set(
          slotIndex,
          signedUrlCacheEntry(signedUrl, fingerprint, Date.now()),
        );
        setSnapshot((prev) => ({
          ...prev,
          prints: prev.prints.map((p) =>
            p.slotIndex === slotIndex ? { ...p, photoUrl: signedUrl } : p,
          ),
        }));
      } catch {
        // Keep the placeholder; the next refresh retries signing.
      }
    },
    [liveEnabled, authClient, setSnapshot],
  );

  const refreshPrintPhotoUrl = useCallback(
    (slotIndex: number) => {
      // A local pending/demo uri failing to load is not a signing
      // problem; signing the server slot could show a different print.
      const print = snapshotRef.current.prints.find((p) => p.slotIndex === slotIndex);
      if (print?.photoUrl && !/^https?:\/\//.test(print.photoUrl)) return;
      // One forced re-sign per slot per minute: a permanently broken
      // object must not spin presign in a loop.
      const last = photoRetryAtRef.current.get(slotIndex) ?? 0;
      if (Date.now() - last < 60_000) return;
      photoRetryAtRef.current.set(slotIndex, Date.now());
      photoUrlCacheRef.current.delete(slotIndex);
      void resolvePrintPhotoUrl(slotIndex, true);
    },
    [resolvePrintPhotoUrl],
  );

  const ensurePrintPhotoUrlFresh = useCallback(
    (slotIndex: number) => {
      if (!liveEnabled) return;
      const print = snapshotRef.current.prints.find((p) => p.slotIndex === slotIndex);
      if (!print) return;
      const fresh = getFreshSignedUrl(
        photoUrlCacheRef.current,
        slotIndex,
        printFingerprint(print),
        Date.now(),
      );
      if (!printPhotoNeedsResign(print, fresh)) return;
      if (fresh) {
        // Still-valid cached URL just needs applying to the print.
        void resolvePrintPhotoUrl(slotIndex);
        return;
      }
      refreshPrintPhotoUrl(slotIndex);
    },
    [liveEnabled, resolvePrintPhotoUrl, refreshPrintPhotoUrl],
  );

  const refreshRoom = useCallback(
    (force = false): Promise<void> => {
      if (!liveEnabled || !authClient || !couple) return Promise.resolve();
      if (refreshInFlightRef.current && !force) return refreshInFlightRef.current;
      const generation = ++refreshGenerationRef.current;
      let run: Promise<void> = Promise.resolve();
      run = (async () => {
        try {
          const data = await authClient.apiClient.request<{
            state?: Record<string, unknown> | null;
            photos?: Array<Record<string, unknown>>;
            lights?: Array<Record<string, unknown>>;
          }>({
            method: 'GET',
            path: '/api/v1/room',
          });
          if (generation !== refreshGenerationRef.current) return;
          if (Array.isArray(data?.lights) && user) {
            for (const row of data.lights) {
              const ownerId = String(row.user_id ?? row.userId ?? '');
              if (!ownerId || ownerId === user.id) continue;
              const mappedState = mapServerDollState(row.state);
              if (mappedState) setPartnerState(mappedState, row.dnd_enabled === 1 || row.dnd_enabled === true);
            }
          }
          const stateRow = data?.state ?? null;
          const atmosphereRaw =
            typeof stateRow?.atmosphere === 'string' ? stateRow.atmosphere : 'warm_lamp';
          const atmosphere = (
            (ROOM_ATMOSPHERE_ORDER as readonly string[]).includes(atmosphereRaw)
              ? atmosphereRaw
              : 'warm_lamp'
          ) as RoomAtmosphere;
          const lampBy =
            typeof stateRow?.lamp_lit_by_user_id === 'string'
              ? stateRow.lamp_lit_by_user_id
              : null;
          const lampAtRaw = stateRow?.lamp_lit_at;
          const lampAt =
            typeof lampAtRaw === 'number'
              ? unixSecondsToIso(lampAtRaw)
              : typeof lampAtRaw === 'string'
                ? lampAtRaw
                : null;
          const nowMs = Date.now();
          const serverPrints = Array.isArray(data?.photos)
            ? data.photos
                .map((row) => mapRoomPhotoRow(row, couple.id))
                .filter((item): item is RoomPrintDto => item !== null)
                .map((item) => {
                  const cached = getFreshSignedUrl(
                    photoUrlCacheRef.current,
                    item.slotIndex,
                    printFingerprint(item),
                    nowMs,
                  );
                  return cached ? { ...item, photoUrl: cached } : item;
                })
            : [];
          // Server rows retire their confirmed-local twins.
          for (const row of serverPrints) confirmedPrintsRef.current.delete(row.slotIndex);
          const prints = reconcilePrints(
            serverPrints,
            [...pendingPrintsRef.current.values()],
            [...confirmedPrintsRef.current.values()],
            pendingRemovalsRef.current,
          );
          setSnapshot((prev) => ({
            ...prev,
            atmosphere,
            lastLampLitByUserId: lampBy,
            lastLampLitAt: lampAt,
            prints,
            syncStale: false,
            syncError: null,
          }));
          for (const p of prints) {
            if (!p.photoUrl && !pendingPrintsRef.current.has(p.slotIndex)) {
              void resolvePrintPhotoUrl(p.slotIndex);
            }
          }
        } catch {
          if (generation !== refreshGenerationRef.current) return;
          // Keep the current wall; mark it stale instead of faking an
          // empty room.
          setSnapshot((prev) => ({
            ...prev,
            syncStale: true,
            syncError: '房间同步失败，照片墙可能不是最新',
          }));
        } finally {
          if (refreshInFlightRef.current === run) refreshInFlightRef.current = null;
        }
      })();
      refreshInFlightRef.current = run;
      return run;
    },
    [liveEnabled, authClient, couple, user, setPartnerState, resolvePrintPhotoUrl, setSnapshot],
  );

  // Reset room state on identity change so guest sandbox data (and signed
  // URLs) never migrate across accounts.
  useEffect(() => {
    pendingPrintsRef.current.clear();
    confirmedPrintsRef.current.clear();
    pendingRemovalsRef.current.clear();
    photoUrlCacheRef.current.clear();
    refreshGenerationRef.current += 1;
    refreshInFlightRef.current = null;
    setSnapshot(
      createInitialRoomSnapshot({
        atmosphere: 'warm_lamp',
        prints: tier === 'paired' ? [] : createDemoRoomPrints(),
      }),
    );
    setSelfInRoom(false);
    if (liveEnabled) {
      void refreshRoom(true);
    }
    // refreshRoom identity changes with couple/user; identity reset is
    // keyed on the account itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, tier]);

  const handleRoomEvent = useCallback(
    (event: { type: string; payload?: unknown; timestamp?: string }) => {
      if (event.type === 'resync') {
        if (liveEnabled) void refreshRoom(true);
        return;
      }
      if (!event.type.startsWith('room.')) return;
      const payload = (event.payload ?? {}) as Record<string, unknown>;
      if (event.type === 'room.print_removed') {
        const slot = Number(payload.slotIndex ?? payload.wall_slot_index);
        if (Number.isInteger(slot)) photoUrlCacheRef.current.delete(slot);
      }
      setSnapshot((prev) =>
        applyRoomRealtimeEvent(prev, {
          type: event.type,
          seq: 0,
          timestamp: event.timestamp ?? new Date().toISOString(),
          payload,
        } as never),
      );
      if (event.type === 'room.lamp_resonance') {
        setWarmPulseToken((n) => n + 1);
      }
      if (event.type === 'room.print_added') {
        const raw = payload.print as Record<string, unknown> | undefined;
        const slot = Number(raw?.slotIndex ?? raw?.slot_index ?? payload.wallSlotIndex);
        if (Number.isInteger(slot)) {
          // Partner's print arrives without a signed URL; fetch one. Our
          // own echo keeps the URL already on screen via the reducer.
          const current = snapshotRef.current.prints.find((p) => p.slotIndex === slot);
          if (!current?.photoUrl) void resolvePrintPhotoUrl(slot, true);
        }
      }
    },
    [liveEnabled, refreshRoom, resolvePrintPhotoUrl, setSnapshot],
  );

  // Doll-light updates ride the shared messages channel.
  useEffect(() => {
    return subscribe((event) => {
      if ((event.type as string) === 'doll_light' && user) {
        const payload = event.payload as Record<string, unknown> | null;
        const ownerId = String(payload?.userId ?? payload?.user_id ?? '');
        if (ownerId && ownerId !== user.id) {
          const mappedState = mapServerDollState(payload?.state);
          if (mappedState) {
            setPartnerState(
              mappedState,
              payload?.dndEnabled === true ||
                payload?.dnd_enabled === 1 ||
                payload?.dnd_enabled === true,
            );
          }
        }
      }
    });
  }, [subscribe, user, setPartnerState]);

  // Dedicated room channel: presence registration and room.* events only
  // exist on /room/live, and presence must mean "in the room", so the
  // socket connects on enter and disconnects on leave.
  const roomClientRef = useRef<RealtimeClient | null>(null);
  const getRoomClient = useCallback((): RealtimeClient | null => {
    if (roomClientRef.current) return roomClientRef.current;
    const baseUrl = getApiBaseUrl();
    if (!baseUrl) return null;
    const tokenStorage = createSecureTokenStorage();
    roomClientRef.current = createWebSocketRealtimeClient({
      baseWsUrl: httpBaseUrlToWsLiveUrl(baseUrl, '/api/v1/room/live'),
      getAccessToken: async () => (await tokenStorage.getTokens())?.accessToken ?? null,
      refreshAccessToken: async (failedToken) =>
        getConfiguredAuthClient()?.apiClient.refreshAccessToken(failedToken) ?? null,
    });
    return roomClientRef.current;
  }, []);

  useEffect(() => {
    const client = getRoomClient();
    if (!client) return;
    return client.subscribe((event) => {
      handleRoomEvent({
        type: event.type as string,
        payload: event.payload,
        timestamp: event.timestamp,
      });
    });
  }, [getRoomClient, handleRoomEvent]);

  const enterRoom = useCallback(() => {
    setSelfInRoom(true);
    if (liveEnabled && couple) {
      void refreshRoom();
      getRoomClient()?.connect(couple.id, null);
    }
  }, [liveEnabled, couple, refreshRoom, getRoomClient]);

  const leaveRoom = useCallback(() => {
    setSelfInRoom(false);
    roomClientRef.current?.disconnect();
    setSnapshot((prev) => ({ ...prev, partnerInRoom: false }));
  }, [setSnapshot]);

  const setAtmosphere = useCallback(
    async (atmosphere: RoomAtmosphere): Promise<boolean> => {
      const previous = snapshotRef.current.atmosphere;
      setSnapshot((prev) => ({ ...prev, atmosphere }));
      if (!liveEnabled || !authClient) return true;
      try {
        await authClient.apiClient.request({
          method: 'POST',
          path: '/api/v1/room/atmosphere',
          body: { atmosphere },
        });
        return true;
      } catch {
        setSnapshot((prev) =>
          prev.atmosphere === atmosphere ? { ...prev, atmosphere: previous } : prev,
        );
        return false;
      }
    },
    [liveEnabled, authClient, setSnapshot],
  );

  const triggerWarmLamp = useCallback(async (): Promise<boolean> => {
    const previous = {
      by: snapshotRef.current.lastLampLitByUserId,
      at: snapshotRef.current.lastLampLitAt,
    };
    const nowIso = new Date().toISOString();
    setWarmPulseToken((n) => n + 1);
    setSnapshot((prev) => ({
      ...prev,
      lastLampLitByUserId: user?.id ?? 'guest-sandbox',
      lastLampLitAt: nowIso,
    }));
    if (!liveEnabled || !authClient) return true;
    try {
      await authClient.apiClient.request({
        method: 'POST',
        path: '/api/v1/room/lamp',
        body: {},
      });
      return true;
    } catch {
      setSnapshot((prev) => ({
        ...prev,
        lastLampLitByUserId: previous.by,
        lastLampLitAt: previous.at,
      }));
      return false;
    }
  }, [user?.id, liveEnabled, authClient, setSnapshot]);

  const addDarkroomPrint = useCallback(
    async (
      input: Omit<PlanPhotoWallAddInput, 'authorId' | 'id'>,
    ): Promise<AddDarkroomPrintResult> => {
      const validation = validateDarkroomCommit(input, snapshotRef.current.prints);
      if (!validation.ok) return { status: 'failed', message: validation.message };
      const id = `print-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const result = planPhotoWallAdd(snapshotRef.current.prints, {
        ...input,
        sourceId: normalizeDarkroomSourceId(input.sourceId),
        id,
        authorId: user?.id ?? (isPaired ? 'me' : 'guest-sandbox'),
      });
      if (result.status === 'full_requires_choice') return result;
      const slotIndex = result.print.slotIndex;
      const replacedPrint = result.status === 'replaced' ? result.replacedPrint : null;

      if (!liveEnabled || !authClient) {
        // Guest/unpaired: local-only print, labelled as such by the demo
        // banner; nothing claims to have reached a server.
        setSnapshot((prev) => ({ ...prev, prints: result.nextPrints }));
        return result;
      }

      pendingPrintsRef.current.set(slotIndex, result.print);
      setSnapshot((prev) => ({ ...prev, prints: result.nextPrints }));

      const rollback = (message: string): AddDarkroomPrintResult => {
        pendingPrintsRef.current.delete(slotIndex);
        setSnapshot((prev) => ({
          ...prev,
          prints: replacedPrint
            ? prev.prints.map((p) => (p.slotIndex === slotIndex ? replacedPrint : p))
            : prev.prints.filter((p) => p.slotIndex !== slotIndex),
        }));
        return { status: 'failed', message };
      };

      // Track the failing stage so the message names the real cause
      // (with a short stage/status code) instead of blaming the network.
      let stage: DarkroomPrintStage = 'write_wall';
      try {
        let photoObjectKey: string | undefined;
        const sourceId = normalizeDarkroomSourceId(input.sourceId);
        const fromSource = Boolean(sourceId && input.sourceType !== 'upload');
        if (!fromSource) {
          stage = 'read';
          // Every stage is time-bounded: a stalled stage must fail
          // honestly (draft kept, retry offered), never hang the
          // sheet in `developing` forever (2026-12-25 device hang).
          const blob = await withDarkroomStageTimeout('read', async (signal) =>
            (await fetch(input.photoUrl as string, { signal })).blob(),
          );
          const ext = imageExtensionForUpload(blob.type, input.photoUrl);
          if (!ext) {
            return rollback('这张照片的格式暂时冲印不了，换一张 JPG/PNG 照片试试（读图）');
          }
          if (blob.size > MAX_PRINT_IMAGE_BYTES) {
            return rollback('这张照片太大了（超过 10MB），换一张小一点的试试（读图）');
          }
          stage = 'presign';
          const presigned = await withDarkroomStageTimeout('presign', () =>
            authClient.apiClient.request<{
              object_key?: string;
              url?: string;
            }>({
              method: 'POST',
              path: '/api/v1/media/presign',
              body: { kind: 'image', filename: `print.${ext}`, size: blob.size },
            }),
          );
          if (!presigned?.object_key || !presigned?.url) {
            return rollback(darkroomPrintFailureMessage('presign'));
          }
          stage = 'upload';
          const put = await withDarkroomStageTimeout('upload', (signal) =>
            fetch(presigned.url as string, { method: 'PUT', body: blob, signal }),
          );
          if (!put.ok) {
            return rollback(darkroomPrintFailureMessage('upload', put.status));
          }
          photoObjectKey = presigned.object_key;
        }
        stage = 'write_wall';
        await withDarkroomStageTimeout('write_wall', () =>
          authClient.apiClient.request({
            method: 'POST',
            path: '/api/v1/room/prints',
            body: buildRoomPrintPayload({
              slotIndex,
              sourceType: input.sourceType,
              sourceId,
              note: input.note ?? '',
              photoObjectKey,
              replace: result.status === 'replaced',
            }),
          }),
        );
      } catch (err) {
        if (err instanceof DarkroomStageTimeoutError) {
          // A timed-out write_wall may still land server-side; pull
          // the real wall so local state reconciles with the server
          // instead of claiming either outcome.
          if (stage === 'write_wall') void refreshRoom(true);
          return rollback(darkroomPrintFailureMessage(stage, 'timeout'));
        }
        const status = errorStatus(err);
        // 409/404 copy describes the wall write; earlier stages must
        // not claim the wall changed or a memory vanished.
        if (stage === 'write_wall' && status === 409) {
          void refreshRoom(true);
          return rollback('照片墙刚刚有变化，这张没挂上，刷新后再试一次');
        }
        if (stage === 'write_wall' && status === 404) {
          return rollback('这条回忆的照片已经不在了，换一条试试');
        }
        return rollback(darkroomPrintFailureMessage(stage, status));
      }

      pendingPrintsRef.current.delete(slotIndex);
      confirmedPrintsRef.current.set(slotIndex, result.print);
      photoUrlCacheRef.current.delete(slotIndex);
      void refreshRoom(true);
      return result;
    },
    [user?.id, isPaired, liveEnabled, authClient, refreshRoom, setSnapshot],
  );

  const removeWallPrint = useCallback(
    async (slotIndex: number): Promise<RoomPrintDto | null> => {
      const removed = removePhotoWallPrint(snapshotRef.current.prints, slotIndex);
      if (!removed.removed) return null;
      if (!liveEnabled || !authClient) {
        setSnapshot((prev) => ({ ...prev, prints: removed.nextPrints }));
        return removed.removed;
      }
      pendingRemovalsRef.current.add(slotIndex);
      setSnapshot((prev) => ({ ...prev, prints: removed.nextPrints }));
      try {
        await withDarkroomStageTimeout('write_wall', () =>
          authClient.apiClient.request({
            method: 'POST',
            path: '/api/v1/room/prints',
            body: { wall_slot_index: slotIndex, remove: true },
          }),
        );
      } catch {
        pendingRemovalsRef.current.delete(slotIndex);
        setSnapshot((prev) => ({
          ...prev,
          prints: [...prev.prints, removed.removed as RoomPrintDto].sort(
            (a, b) => a.slotIndex - b.slotIndex,
          ),
        }));
        return null;
      }
      pendingRemovalsRef.current.delete(slotIndex);
      confirmedPrintsRef.current.delete(slotIndex);
      photoUrlCacheRef.current.delete(slotIndex);
      return removed.removed;
    },
    [liveEnabled, authClient, setSnapshot],
  );

  const updatePrintNote = useCallback(
    async (slotIndex: number, note: string): Promise<boolean> => {
      const trimmed = note.trim().slice(0, POLAROID_NOTE_MAX_CHARS);
      const previous =
        snapshotRef.current.prints.find((p) => p.slotIndex === slotIndex)?.note ?? null;
      if (previous === null) return false;
      setSnapshot((prev) => ({
        ...prev,
        prints: prev.prints.map((p) => (p.slotIndex === slotIndex ? { ...p, note: trimmed } : p)),
      }));
      if (!liveEnabled || !authClient) return true;
      try {
        await withDarkroomStageTimeout('write_wall', () =>
          authClient.apiClient.request({
            method: 'POST',
            path: '/api/v1/room/prints/note',
            body: { wall_slot_index: slotIndex, note: trimmed },
          }),
        );
        return true;
      } catch {
        setSnapshot((prev) => ({
          ...prev,
          prints: prev.prints.map((p) =>
            p.slotIndex === slotIndex ? { ...p, note: previous } : p,
          ),
        }));
        return false;
      }
    },
    [liveEnabled, authClient, setSnapshot],
  );

  const value = useMemo<RoomContextValue>(
    () => ({
      snapshot,
      selfInRoom,
      warmPulseToken,
      enterRoom,
      leaveRoom,
      setAtmosphere,
      triggerWarmLamp,
      addDarkroomPrint,
      removeWallPrint,
      updatePrintNote,
      refreshPrintPhotoUrl,
      ensurePrintPhotoUrlFresh,
    }),
    [
      snapshot,
      selfInRoom,
      warmPulseToken,
      enterRoom,
      leaveRoom,
      setAtmosphere,
      triggerWarmLamp,
      addDarkroomPrint,
      removeWallPrint,
      updatePrintNote,
      refreshPrintPhotoUrl,
      ensurePrintPhotoUrlFresh,
    ],
  );

  return <RoomContext.Provider value={value}>{children}</RoomContext.Provider>;
}

export function useRoom(): RoomContextValue {
  const ctx = useContext(RoomContext);
  if (!ctx) {
    throw new Error('useRoom must be used inside RoomProvider');
  }
  return ctx;
}
