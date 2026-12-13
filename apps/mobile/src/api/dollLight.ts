import { AppState, Platform } from 'react-native';

import {
  deriveDollPresence,
  DOLL_MISS_EVENT_DURATION_MS,
  type DollEffectiveState,
  type DollMissReceipt,
  type DollPendingMiss,
  type DollPresenceState,
  type DollSnapshot,
  type DollTransport,
  type DollTrueState,
} from '@/doll/protocol';

import { apiBaseUrl, type AuthenticatedRequest } from './client';
import { getCurrentCouple } from './couples';

/**
 * doll-light-v5 票05：后端 /api/v1/doll-light 真实 transport。
 * 登录态选状态/守夜/亮度写后端，拉 me+partner 回填；想念/轻拍发
 * miss 事件按 live/stored 回执；WS 复用 messages/live 通道收
 * doll_light 事件即时刷新，断开 30s 轮询兜底，前台 60s heartbeat。
 * 未配对 403 降级本地（对方失联、不报错刷屏，轮询尝试恢复）。
 */

export interface MyDollLightResponse {
  state: DollTrueState | null;
  dnd_enabled: boolean;
  brightness_percent: number;
  bound: boolean;
  bound_at: string | null;
  device_label: string | null;
  updated_at: string | null;
  heartbeat_at: string | null;
}

export interface PartnerDollLightResponse {
  effective_state: DollEffectiveState;
  state: DollTrueState | null;
  bound: boolean;
  dnd_enabled: boolean;
  updated_at: string | null;
  heartbeat_at: string | null;
}

export interface DollMissEventResponse {
  id: string;
  sender_user_id: string;
  status: 'live' | 'stored' | 'expired';
  created_at: string;
  acknowledged_at: string | null;
}

const BASE = '/api/v1/doll-light';

export function getMyDollLight(request: AuthenticatedRequest) {
  return request<MyDollLightResponse>(`${BASE}/me`);
}
export function updateMyDollLightState(
  request: AuthenticatedRequest,
  state: DollTrueState,
) {
  return request<MyDollLightResponse>(`${BASE}/me/state`, {
    method: 'PUT',
    body: JSON.stringify({ state }),
  });
}
export function heartbeatMyDollLight(request: AuthenticatedRequest) {
  return request<MyDollLightResponse>(`${BASE}/me/heartbeat`, { method: 'POST' });
}
export function updateMyDollLightDnd(request: AuthenticatedRequest, enabled: boolean) {
  return request<MyDollLightResponse>(`${BASE}/me/dnd`, {
    method: 'PUT',
    body: JSON.stringify({ dnd_enabled: enabled }),
  });
}
export function updateMyDollLightBrightness(
  request: AuthenticatedRequest,
  brightnessPercent: number,
) {
  return request<MyDollLightResponse>(`${BASE}/me/brightness`, {
    method: 'PUT',
    body: JSON.stringify({ brightness_percent: brightnessPercent }),
  });
}
export function updateMyDollBinding(
  request: AuthenticatedRequest,
  bound: boolean,
  deviceLabel?: string,
) {
  return request<MyDollLightResponse>(`${BASE}/me/binding`, {
    method: 'PUT',
    body: JSON.stringify(
      deviceLabel === undefined ? { bound } : { bound, device_label: deviceLabel },
    ),
  });
}
export function getPartnerDollLight(request: AuthenticatedRequest) {
  return request<PartnerDollLightResponse>(`${BASE}/partner`);
}
export function sendDollMiss(request: AuthenticatedRequest) {
  return request<DollMissEventResponse>(`${BASE}/miss`, { method: 'POST' });
}
export function getPendingDollMiss(request: AuthenticatedRequest) {
  return request<{ items: DollMissEventResponse[] }>(`${BASE}/miss/pending`);
}
export function ackDollMiss(request: AuthenticatedRequest, missId: string) {
  return request<DollMissEventResponse>(
    `${BASE}/miss/${encodeURIComponent(missId)}/ack`,
    { method: 'POST' },
  );
}

export interface DollLightWsEvent {
  kind: 'state' | 'dnd' | 'binding' | 'miss' | 'miss_ack';
  user_id?: string;
  sender_user_id?: string;
  id?: string;
  status?: 'live' | 'stored' | 'expired';
  state?: DollTrueState | null;
  effective_state?: DollEffectiveState;
  dnd_enabled?: boolean;
  bound?: boolean;
}

export function parseDollLightWsEvent(data: string): DollLightWsEvent | null {
  try {
    const parsed = JSON.parse(data) as { type?: string; data?: DollLightWsEvent };
    if (parsed.type !== 'doll_light' || !parsed.data?.kind) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

interface SocketLike {
  addEventListener: (
    type: 'open' | 'message' | 'close' | 'error',
    listener: (event: { data?: string }) => void,
  ) => void;
  send?: (data: string) => void;
  close: () => void;
}

export type DollSocketFactory = (
  url: string,
  protocols?: string | string[],
  options?: { headers: Record<string, string> },
) => SocketLike;

export interface RemoteDollTransportOptions {
  request: AuthenticatedRequest;
  /** I12: getter form lets token refresh reuse the same transport. */
  accessToken: string | (() => string | null);
  userId: string;
  apiBaseUrl?: string;
  platform?: string;
  socketFactory?: DollSocketFactory;
  pollIntervalMs?: number;
  heartbeatIntervalMs?: number;
  missDurationMs?: number;
  reconnectDelayMs?: number;
  isForeground?: () => boolean;
  wsHeartbeatIntervalMs?: number;
  wsPongTimeoutMs?: number;
}

const PLAYBACK_AUTH_TTL_MS = 5 * 60 * 1000;
const TRUE_STATES: readonly string[] = ['home', 'out', 'presleep', 'sleep'];

function initialRemoteSnapshot(): DollSnapshot {
  return deriveDollPresence({
    myPresence: 'idle',
    partnerPresence: 'lost',
    myState: null,
    myDnd: false,
    partnerEffective: 'lost',
    partnerDnd: false,
    partnerBound: false,
    bound: false,
    deviceLabel: null,
    pendingMiss: [],
    incomingMiss: null,
    lastMissReceipt: null,
    mode: 'remote',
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
}

/** Node/Jest 环境下不让 transport 定时器拖住进程；RN 无 unref 时跳过。 */
function unrefTimer<T>(timer: T): T {
  const candidate = timer as { unref?: () => void };
  if (candidate && typeof candidate.unref === 'function') candidate.unref();
  return timer;
}

function errorStatus(error: unknown): number | null {
  if (error && typeof error === 'object' && 'status' in error) {
    const status = (error as { status?: unknown }).status;
    return typeof status === 'number' ? status : null;
  }
  return null;
}

export function createRemoteDollTransport(
  options: RemoteDollTransportOptions,
): DollTransport {
  const {
    request,
    accessToken,
    userId,
    apiBaseUrl: baseUrl = apiBaseUrl,
    platform = Platform.OS,
    pollIntervalMs = 30_000,
    heartbeatIntervalMs = 60_000,
    missDurationMs = DOLL_MISS_EVENT_DURATION_MS,
    reconnectDelayMs = 1200,
    isForeground = () => AppState.currentState !== 'background',
    wsHeartbeatIntervalMs = 25_000,
    wsPongTimeoutMs = 10_000,
  } = options;
  const resolveAccessToken = () =>
    typeof accessToken === 'function' ? accessToken() : accessToken;
  const socketFactory: DollSocketFactory | null =
    options.socketFactory ??
    (typeof globalThis.WebSocket === 'function'
      ? (url, protocols, opts) =>
          new (globalThis.WebSocket as unknown as new (
            u: string,
            p?: string | string[] | null,
            o?: { headers: Record<string, string> },
          ) => SocketLike)(url, protocols ?? null, opts)
      : null);

  let snapshot = initialRemoteSnapshot();
  const listeners = new Set<(s: DollSnapshot) => void>();
  let coupleId: string | null = null;
  let socket: SocketLike | null = null;
  let socketOpen = false;
  let started = false;
  let disposed = false;
  let reconnectAttempt = 0;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  let missTimer: ReturnType<typeof setTimeout> | null = null;
  let refreshInFlight: Promise<DollSnapshot> | null = null;
  // 本地改动字段：降级期间的改动恢复后全量推回；非降级写失败只
  // 回推 binding，其余以服务端为准（不全量覆盖另一端的改动）。
  const dirtyFields = new Set<'state' | 'dnd' | 'brightness' | 'binding'>();
  // I16: per-field write generation; a field stays dirty from optimistic
  // apply until its own write confirms, and stale completions/refreshes
  // must not clear a newer write's dirty flag.
  const writeSeq = { state: 0, dnd: 0, brightness: 0, binding: 0 };
  const inFlightWrites = new Set<'state' | 'dnd' | 'brightness' | 'binding'>();
  let wsPingTimer: ReturnType<typeof setInterval> | null = null;
  let wsPongTimer: ReturnType<typeof setTimeout> | null = null;
  const clearWsHeartbeat = () => {
    if (wsPingTimer) clearInterval(wsPingTimer);
    if (wsPongTimer) clearTimeout(wsPongTimer);
    wsPingTimer = null;
    wsPongTimer = null;
  };

  const emit = () => {
    snapshot = deriveDollPresence(snapshot);
    for (const listener of listeners) listener(snapshot);
    return snapshot;
  };

  // 真机反馈状态跳变根因：写失败/在途时 dirtyFields 留有本地选中，
  // 轮询 refresh 与 heartbeat 的 applyMe 用服务端旧值覆盖乐观值，
  // 十多秒后选中态跳回。preserveDirty：未确认字段以本地为准，
  // refresh 再把它们回推服务端（见 refresh dirty 分支）。
  const applyMe = (me: MyDollLightResponse, preserveDirty = true) => {
    const keep = (field: 'state' | 'dnd' | 'brightness' | 'binding') =>
      preserveDirty && dirtyFields.has(field);
    snapshot = {
      ...snapshot,
      myState: keep('state') ? snapshot.myState : me.state,
      myDnd: keep('dnd') ? snapshot.myDnd : me.dnd_enabled,
      bound: keep('binding') ? snapshot.bound : me.bound,
      deviceLabel: keep('binding') ? snapshot.deviceLabel : me.device_label,
      device: {
        ...snapshot.device,
        paired: keep('binding') ? snapshot.bound : me.bound,
        online: keep('binding') ? snapshot.bound : me.bound,
        brightnessPercent: keep('brightness')
          ? snapshot.device.brightnessPercent
          : me.brightness_percent,
      },
    };
  };

  const applyPartner = (partner: PartnerDollLightResponse) => {
    snapshot = {
      ...snapshot,
      partnerEffective: partner.effective_state,
      partnerDnd: partner.dnd_enabled,
      partnerBound: partner.bound,
    };
  };

  const ackQuietly = (id: string) => {
    void ackDollMiss(request, id).catch(() => undefined);
  };

  /** 呈现一条想念（双脉 missDurationMs），到期后逐条呈现下一条。 */
  const presentMiss = (id: string) => {
    if (missTimer) clearTimeout(missTimer);
    clearWsHeartbeat();
    snapshot = { ...snapshot, incomingMiss: { id, receivedAtMs: Date.now() } };
    emit();
    missTimer = unrefTimer(setTimeout(() => {
      missTimer = null;
      snapshot = { ...snapshot, incomingMiss: null };
      // 多条 pending 逐条呈现：本条 ack 已发，继续下一条；自己已
      // 开守夜则寄存剩余，不亮灯不 ack。
      const next = snapshot.myDnd ? undefined : snapshot.pendingMiss[0];
      if (next) {
        snapshot = {
          ...snapshot,
          pendingMiss: snapshot.pendingMiss.filter((i) => i.id !== next.id),
        };
        presentMiss(next.id);
        ackQuietly(next.id);
      } else {
        emit();
      }
    }, missDurationMs));
  };

  /**
   * pending 处理（寄存语义）：自己守夜中一律不亮灯不 ack（live 也
   * 寄存），关守夜后呈现；正在呈现一条时其余排队逐条呈现。
   * stored 仅在 presentStored（refresh/关守夜拉取）时呈现，WS
   * stored 事件只登记 pending 不亮灯。
   */
  const applyPending = (items: DollMissEventResponse[], presentStored = true) => {
    const presentingId = snapshot.incomingMiss?.id;
    const pending: DollPendingMiss[] = items
      .filter(
        (i) =>
          (i.status === 'live' || i.status === 'stored') &&
          i.id !== presentingId,
      )
      .map((i) => ({
        id: i.id,
        senderUserId: i.sender_user_id,
        status: i.status as 'live' | 'stored',
        createdAt: i.created_at,
      }));
    snapshot = { ...snapshot, pendingMiss: pending };
    if (snapshot.myDnd || snapshot.incomingMiss) return;
    const presentable = pending.find(
      (i) => i.status === 'live' || presentStored,
    );
    if (presentable) {
      snapshot = {
        ...snapshot,
        pendingMiss: pending.filter((i) => i.id !== presentable.id),
      };
      presentMiss(presentable.id);
      ackQuietly(presentable.id);
    }
  };

  /** 拉 pending 并按寄存语义处理（WS 事件/关守夜共用）。 */
  const pullPending = (presentStored = true) => {
    void getPendingDollMiss(request)
      .then((pending) => {
        applyPending(pending.items, presentStored);
        emit();
      })
      .catch(() => undefined);
  };

  const enterDegraded = () => {
    snapshot = {
      ...snapshot,
      degraded: true,
      partnerEffective: 'lost',
      partnerDnd: false,
      partnerBound: false,
      incomingMiss: null,
    };
    emit();
  };

  const refresh = async (): Promise<DollSnapshot> => {
    if (refreshInFlight) return refreshInFlight;
    refreshInFlight = (async () => {
      try {
        const [me, partner, pending] = await Promise.all([
          getMyDollLight(request),
          getPartnerDollLight(request),
          getPendingDollMiss(request),
        ]);
        // wasDegraded 门控（票07）：只有降级恢复才全量回推本地改动
        // （状态/守夜/亮度/绑定，含票06 绑定暂存）；非降级写失败不
        // 全量回推覆盖服务端，只回推 binding，其余字段以服务端为准。
        const wasDegraded = snapshot.degraded;
        const dirtySeqAtStart = { ...writeSeq };
        snapshot = { ...snapshot, degraded: false };
        if (dirtyFields.size > 0 && (wasDegraded || dirtyFields.has('state') || dirtyFields.has('dnd') || dirtyFields.has('brightness'))) {
          applyMe(me);
          const local = {
            state: snapshot.myState,
            dnd: snapshot.myDnd,
            brightnessPercent: snapshot.device.brightnessPercent,
            bound: snapshot.bound,
            deviceLabel: snapshot.deviceLabel,
          };
          // 降级恢复全量回推；非降级只回推未确认字段，不覆盖另一端。
          if (local.state && (wasDegraded || dirtyFields.has('state')) && !inFlightWrites.has('state')) {
            applyMe(await updateMyDollLightState(request, local.state));
          }
          if ((wasDegraded || dirtyFields.has('dnd')) && !inFlightWrites.has('dnd')) {
            applyMe(await updateMyDollLightDnd(request, local.dnd));
          }
          if ((wasDegraded || dirtyFields.has('brightness')) && !inFlightWrites.has('brightness')) {
            applyMe(
              await updateMyDollLightBrightness(request, local.brightnessPercent),
            );
          }
          if ((wasDegraded || dirtyFields.has('binding')) && !inFlightWrites.has('binding')) {
            applyMe(
              await updateMyDollBinding(
                request,
                local.bound,
                local.deviceLabel ?? undefined,
              ),
            );
          }
          for (const field of [...dirtyFields]) {
            if (
              writeSeq[field] === dirtySeqAtStart[field] &&
              !inFlightWrites.has(field)
            ) {
              dirtyFields.delete(field);
            }
          }
        } else if (dirtyFields.has('binding') && !inFlightWrites.has('binding')) {
          const localBinding = {
            bound: snapshot.bound,
            deviceLabel: snapshot.deviceLabel,
          };
          applyMe(me);
          applyMe(
            await updateMyDollBinding(
              request,
              localBinding.bound,
              localBinding.deviceLabel ?? undefined,
            ),
          );
          if (writeSeq.binding === dirtySeqAtStart.binding) {
            dirtyFields.delete('binding');
          }
        } else {
          // I16: never blanket-clear dirty; applyMe preserves dirty fields.
          applyMe(me);
        }
        applyPartner(partner);
        applyPending(pending.items);
        emit();
        if (!coupleId) void resolveCoupleAndConnect();
        return snapshot;
      } catch (error) {
        if (errorStatus(error) === 403) {
          enterDegraded();
          return snapshot;
        }
        // 网络等瞬时错误保留上次快照，轮询兜底重试，不刷屏。
        return snapshot;
      } finally {
        refreshInFlight = null;
      }
    })();
    return refreshInFlight;
  };

  const heartbeat = async () => {
    if (snapshot.degraded || !isForeground()) return;
    try {
      applyMe(await heartbeatMyDollLight(request));
      emit();
    } catch (error) {
      if (errorStatus(error) === 403) enterDegraded();
    }
  };

  const ensurePolling = () => {
    if (pollTimer || disposed) return;
    pollTimer = unrefTimer(setInterval(() => {
      if (isForeground() && (!socketOpen || snapshot.degraded)) void refresh();
    }, pollIntervalMs));
  };

  const connectSocket = () => {
    if (!started || !socketFactory || !coupleId || disposed || socket) return;
    const wsBase = baseUrl
      .replace(/^https:/, 'wss:')
      .replace(/^http:/, 'ws:')
      .replace(/\/+$/, '');
    const url = `${wsBase}/api/v1/messages/live/${encodeURIComponent(coupleId)}`;
    const isWeb = platform === 'web';
    const token = resolveAccessToken();
    if (!token) {
      ensurePolling();
      return;
    }
    let active: SocketLike;
    try {
      active = socketFactory(
        url,
        isWeb ? ['timemate', `access-token.${token}`] : undefined,
        isWeb ? undefined : { headers: { Authorization: `Bearer ${token}` } },
      );
    } catch {
      ensurePolling();
      return;
    }
    socket = active;
    active.addEventListener('open', () => {
      if (socket !== active) return;
      socketOpen = true;
      reconnectAttempt = 0;
      void refresh();
      // I13: half-open sockets must not suppress polling forever.
      clearWsHeartbeat();
      if (typeof active.send === 'function' && wsHeartbeatIntervalMs > 0) {
        wsPingTimer = unrefTimer(
          setInterval(() => {
            if (socket !== active || disposed) return;
            try {
              active.send?.('ping');
            } catch {
              active.close();
              return;
            }
            if (wsPongTimer) clearTimeout(wsPongTimer);
            wsPongTimer = unrefTimer(
              setTimeout(() => {
                wsPongTimer = null;
                if (socket === active && !disposed) active.close();
              }, wsPongTimeoutMs),
            );
          }, wsHeartbeatIntervalMs),
        );
      }
    });
    active.addEventListener('message', (event) => {
      if (wsPongTimer) {
        clearTimeout(wsPongTimer);
        wsPongTimer = null;
      }
      if (typeof event.data !== 'string') return;
      const parsed = parseDollLightWsEvent(event.data);
      if (parsed) handleWsEvent(parsed);
    });
    // error/close 统一幂等 teardown：先摘掉 socket 再 close()。
    // 某些 WebSocket 实现在 close() 里同步再派发 error，若 error
    // 处理器直接 close 会递归爆栈（CI RangeError）。摘掉后重入
    // 直接 return；error 先到也能调度重连，不等 close 事件。
    const onSocketDown = () => {
      if (socket !== active) return;
      clearWsHeartbeat();
      socket = null;
      socketOpen = false;
      ensurePolling();
      if (!disposed && started) {
        const delay = Math.min(reconnectDelayMs * 2 ** reconnectAttempt, 15_000);
        reconnectAttempt += 1;
        reconnectTimer = unrefTimer(setTimeout(() => {
          reconnectTimer = null;
          connectSocket();
        }, delay));
      }
      try {
        active.close();
      } catch {
        // 已关闭的 socket 忽略
      }
    };
    active.addEventListener('error', onSocketDown);
    active.addEventListener('close', onSocketDown);
  };

  const resolveCoupleAndConnect = async () => {
    if (coupleId) {
      connectSocket();
      return;
    }
    try {
      const couple = await getCurrentCouple(request);
      coupleId = couple.id;
      connectSocket();
    } catch {
      // 未配对/瞬时失败：轮询兜底，refresh 成功后会再试。
      ensurePolling();
    }
  };

  const handleWsEvent = (event: DollLightWsEvent) => {
    if (event.kind === 'miss') {
      // 自己发的回声不亮灯；stored 不亮灯只刷新 pending。
      if (!event.id || event.sender_user_id === userId) return;
      if (event.status === 'stored') {
        pullPending(false);
        return;
      }
      if (event.status === 'live') {
        // 自己守夜中或正在呈现另一条：寄存/排队，不亮灯不 ack，
        // 拉 pending 登记，关守夜/上一条呈现完再逐条呈现。
        if (snapshot.myDnd || snapshot.incomingMiss) {
          pullPending(false);
          return;
        }
        presentMiss(event.id);
        ackQuietly(event.id);
      }
      return;
    }
    if (event.kind === 'miss_ack') return;
    // state/dnd/binding：事件含操作者自己，按 user_id 区分对方/自己。
    if (event.user_id === userId) {
      snapshot = {
        ...snapshot,
        myState: dirtyFields.has('state')
          ? snapshot.myState
          : (event.state ?? snapshot.myState),
        myDnd: dirtyFields.has('dnd')
          ? snapshot.myDnd
          : (event.dnd_enabled ?? snapshot.myDnd),
        bound: dirtyFields.has('binding')
          ? snapshot.bound
          : (event.bound ?? snapshot.bound),
        device: {
          ...snapshot.device,
          paired: dirtyFields.has('binding')
            ? snapshot.bound
            : (event.bound ?? snapshot.bound),
          online: dirtyFields.has('binding')
            ? snapshot.bound
            : (event.bound ?? snapshot.bound),
        },
      };
    } else {
      snapshot = {
        ...snapshot,
        partnerEffective: event.effective_state ?? snapshot.partnerEffective,
        partnerDnd: event.dnd_enabled ?? snapshot.partnerDnd,
        partnerBound: event.bound ?? snapshot.partnerBound,
      };
    }
    emit();
    // 自己在另一端关守夜：拉 pending，寄存的想念此时呈现并 ack。
    if (
      event.kind === 'dnd' &&
      event.user_id === userId &&
      event.dnd_enabled === false &&
      !snapshot.degraded
    ) {
      pullPending();
    }
  };

  const start = () => {
    if (started || disposed) return;
    started = true;
    ensurePolling();
    heartbeatTimer = unrefTimer(setInterval(() => void heartbeat(), heartbeatIntervalMs));
    void refresh().then(() => heartbeat());
  };

  const stop = () => {
    disposed = true;
    started = false;
    if (pollTimer) clearInterval(pollTimer);
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    if (reconnectTimer) clearTimeout(reconnectTimer);
    if (missTimer) clearTimeout(missTimer);
    pollTimer = heartbeatTimer = null;
    reconnectTimer = missTimer = null;
    const closing = socket;
    socket = null;
    socketOpen = false;
    closing?.close();
  };

  /**
   * 写操作统一入口：降级本地暂存；403 转降级；其他错误保留乐观值，
   * refresh 时按 wasDegraded 门控决定回推范围（见 refresh）。
   */
  const write = async (
    field: 'state' | 'dnd' | 'brightness' | 'binding',
    optimistic: () => void,
    remote: () => Promise<MyDollLightResponse>,
  ): Promise<DollSnapshot> => {
    optimistic();
    writeSeq[field] += 1;
    const seq = writeSeq[field];
    dirtyFields.add(field);
    emit();
    if (snapshot.degraded) {
      return snapshot;
    }
    inFlightWrites.add(field);
    try {
      const confirmed = await remote();
      if (writeSeq[field] === seq) {
        dirtyFields.delete(field);
        applyMe(confirmed);
      }
      // A newer write superseded this one: keep its optimistic value+dirty.
    } catch (error) {
      dirtyFields.add(field);
      if (errorStatus(error) === 403) {
        enterDegraded();
        return snapshot;
      }
    } finally {
      if (writeSeq[field] === seq) inFlightWrites.delete(field);
    }
    return emit();
  };

  const sendMiss = async (): Promise<{
    snapshot: DollSnapshot;
    receipt: DollMissReceipt | null;
  }> => {
    if (snapshot.degraded) {
      // 降级本地：只播本地光效语义（receipt null），不打后端，
      // 并清旧回执，文案不串旧。
      snapshot = {
        ...snapshot,
        lastWarmPatAt: Date.now(),
        lastMissReceipt: null,
      };
      return { snapshot: emit(), receipt: null };
    }
    try {
      const event = await sendDollMiss(request);
      const receipt: DollMissReceipt = {
        id: event.id,
        status: event.status === 'stored' ? 'stored' : 'live',
      };
      snapshot = {
        ...snapshot,
        lastMissReceipt: receipt,
        lastWarmPatAt: Date.now(),
      };
      return { snapshot: emit(), receipt };
    } catch (error) {
      if (errorStatus(error) === 403) enterDegraded();
      // 失败（含单人 couple 409 partner_missing）清旧回执，本次 null。
      snapshot = {
        ...snapshot,
        lastWarmPatAt: Date.now(),
        lastMissReceipt: null,
      };
      return { snapshot: emit(), receipt: null };
    }
  };

  return {
    async getSnapshot() {
      // 定时器/WS 生命周期归 subscribe 所有（Provider 挂载即订阅）；
      // 单独 getSnapshot 只拉一次，不留悬空定时器。
      return refresh();
    },
    async setMyPresence(next: DollPresenceState) {
      if (TRUE_STATES.includes(next)) {
        const state = next as DollTrueState;
        return write('state', () => {
            snapshot = { ...snapshot, myState: state };
          },
          () => updateMyDollLightState(request, state),
        );
      }
      if (next === 'dnd') {
        return write('dnd', () => {
            snapshot = { ...snapshot, myDnd: !snapshot.myDnd };
          },
          () => updateMyDollLightDnd(request, snapshot.myDnd),
        );
      }
      if (next === 'miss') {
        return (await sendMiss()).snapshot;
      }
      return snapshot;
    },
    async setDnd(enabled: boolean) {
      const result = await write('dnd', () => {
          snapshot = { ...snapshot, myDnd: enabled };
        },
        () => updateMyDollLightDnd(request, enabled),
      );
      // 关守夜后拉 pending：寄存的 stored 想念此时呈现并 ack。
      if (!enabled && !snapshot.degraded) return refresh();
      return result;
    },
    async setBrightness(brightnessPercent: number) {
      const clamped = Math.max(10, Math.min(100, Math.round(brightnessPercent)));
      return write('brightness', () => {
          snapshot = {
            ...snapshot,
            device: { ...snapshot.device, brightnessPercent: clamped },
          };
        },
        () => updateMyDollLightBrightness(request, clamped),
      );
    },
    async setBinding(bound: boolean, deviceLabel?: string) {
      return write('binding', () => {
          snapshot = {
            ...snapshot,
            bound,
            // 与后端一致：解绑清设备名；绑定未给新名时保留旧名。
            deviceLabel: bound ? (deviceLabel ?? snapshot.deviceLabel) : null,
            device: { ...snapshot.device, paired: bound, online: bound },
          };
        },
        () => updateMyDollBinding(request, bound, deviceLabel),
      );
    },
    sendMiss,
    async sendPatWarmth() {
      return sendMiss();
    },
    async authorizeDollPlayback(capsuleId: string) {
      const auth = { capsuleId, expiresAtMs: Date.now() + PLAYBACK_AUTH_TTL_MS };
      snapshot = { ...snapshot, activePlaybackAuth: auth };
      emit();
      return auth;
    },
    refresh,
    subscribe(listener) {
      listeners.add(listener);
      start();
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) stop();
      };
    },
  };
}
