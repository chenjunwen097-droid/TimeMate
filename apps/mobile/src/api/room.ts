import { apiBaseUrl, type AuthenticatedRequest } from './client';

export type RoomAtmosphere =
  | 'auto'
  | 'morning_glow'
  | 'sunny_afternoon'
  | 'sunset_blush'
  | 'warm_lamp'
  | 'rainy_night';

export type ResolvedRoomScene = Exclude<RoomAtmosphere, 'auto'>;

export type PrintSourceType = 'status_card' | 'common_memory' | 'manual_upload';

export interface FilmFrame {
  id: string;
  source_type: PrintSourceType;
  source_id: string | null;
  photo_object_key: string;
  photo_url: string;
  negative_url: string | null;
  caption: string;
  mood_key: string | null;
  captured_date: string;
  owner_name: string;
  printed: boolean;
}

export interface FilmRoll {
  id: string;
  title: string;
  subtitle: string;
  frames: FilmFrame[];
}

export interface DarkroomPrint {
  id: string;
  source_type: PrintSourceType;
  source_id: string | null;
  photo_url: string;
  negative_url: string | null;
  caption: string;
  mood_key: string | null;
  captured_date: string;
  wall_slot_index: number;
  created_by_user_id: string;
  created_at: string;
}

export interface RoomState {
  paired: boolean;
  couple_id: string | null;
  atmosphere: RoomAtmosphere;
  copresence_enabled: boolean;
  partner_in_room: boolean;
  lamp_lit_by_user_id: string | null;
  lamp_lit_by_nickname: string | null;
  lamp_lit_at: string | null;
  prints: DarkroomPrint[];
  film_rolls: FilmRoll[];
}

export interface LampTapResult {
  lamp_lit_by_user_id: string;
  lamp_lit_by_nickname: string;
  lamp_lit_at: string;
  partner_in_room: boolean;
}

export interface DarkroomUploadTarget {
  object_key: string;
  upload_url: string;
  method: 'PUT';
  headers: Record<string, string>;
}

export type RoomRealtimeEvent =
  | { type: 'room.copresence'; data: { partner_in_room: boolean } }
  | {
      type: 'room.atmosphere_updated';
      data: { atmosphere: RoomAtmosphere; updated_by_user_id: string };
    }
  | { type: 'room.lamp_resonance'; data: LampTapResult }
  | { type: 'room.print_added'; data: DarkroomPrint }
  | { type: 'room.print_removed'; data: { id: string } };

export function getRoomState(request: AuthenticatedRequest): Promise<RoomState> {
  return request<RoomState>('/api/v1/room/state');
}

export function updateRoomAtmosphere(
  request: AuthenticatedRequest,
  atmosphere: RoomAtmosphere,
): Promise<RoomState> {
  return request<RoomState>('/api/v1/room/atmosphere', {
    method: 'PATCH',
    body: JSON.stringify({ atmosphere }),
  });
}

export function tapRoomLamp(request: AuthenticatedRequest): Promise<LampTapResult> {
  return request<LampTapResult>('/api/v1/room/lamp-tap', {
    method: 'POST',
  });
}

export function updateRoomPreferences(
  request: AuthenticatedRequest,
  roomCopresenceEnabled: boolean,
): Promise<{ room_copresence_enabled: boolean }> {
  return request<{ room_copresence_enabled: boolean }>('/api/v1/room/preferences', {
    method: 'PATCH',
    body: JSON.stringify({ room_copresence_enabled: roomCopresenceEnabled }),
  });
}

export function createDarkroomUpload(
  request: AuthenticatedRequest,
  payload: { content_type: string; size_bytes: number; file_name: string },
): Promise<DarkroomUploadTarget> {
  return request<DarkroomUploadTarget>('/api/v1/room/darkroom/upload', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function createDarkroomPrint(
  request: AuthenticatedRequest,
  payload: {
    source_type: PrintSourceType;
    source_id?: string | null;
    photo_object_key: string;
    caption?: string;
    mood_key?: string | null;
    captured_date?: string;
  },
): Promise<DarkroomPrint> {
  return request<DarkroomPrint>('/api/v1/room/darkroom/prints', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function deleteDarkroomPrint(
  request: AuthenticatedRequest,
  printId: string,
): Promise<void> {
  return request<void>(`/api/v1/room/darkroom/prints/${encodeURIComponent(printId)}`, {
    method: 'DELETE',
  });
}

export function buildRoomWebSocketUrl(coupleId: string): string {
  const wsOrigin = apiBaseUrl.replace(/^http/i, 'ws');
  return `${wsOrigin}/api/v1/room/live/${encodeURIComponent(coupleId)}`;
}

export interface RoomSocketLike {
  addEventListener: (
    type: 'open' | 'message' | 'close' | 'error',
    listener: (event: { data?: string }) => void,
  ) => void;
  send?: (data: string) => void;
  close: () => void;
  readyState?: number;
  // Legacy property handlers (real WebSocket also supports addEventListener).
  onopen?: (() => void) | null;
  onmessage?: ((event: { data?: string }) => void) | null;
}

export interface RoomLiveSocketOptions {
  socketFactory?: (
    url: string,
    protocols?: string | string[],
  ) => RoomSocketLike;
  heartbeatIntervalMs?: number;
  pongTimeoutMs?: number;
  reconnectDelayMs?: number;
  maxReconnectDelayMs?: number;
}

/**
 * I13: room WS with heartbeat probe + reconnect. Subprotocol must be
 * `access-token.<token>` (backend realtime/auth.py); the old `bearer.`
 * prefix never authenticated.
 */
export function connectRoomLiveSocket(
  coupleId: string,
  accessToken: string,
  onEvent: (event: RoomRealtimeEvent) => void,
  options: RoomLiveSocketOptions = {},
): () => void {
  const {
    heartbeatIntervalMs = 25_000,
    pongTimeoutMs = 10_000,
    reconnectDelayMs = 1200,
    maxReconnectDelayMs = 15_000,
  } = options;
  const socketFactory =
    options.socketFactory ??
    (typeof WebSocket !== 'undefined'
      ? (url: string, protocols?: string | string[]) =>
          new WebSocket(url, protocols) as unknown as RoomSocketLike
      : null);
  if (!socketFactory) {
    return () => undefined;
  }

  let socket: RoomSocketLike | null = null;
  let closed = false;
  let reconnectAttempt = 0;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let pingTimer: ReturnType<typeof setInterval> | null = null;
  let pongTimer: ReturnType<typeof setTimeout> | null = null;

  const clearHeartbeat = () => {
    if (pingTimer) clearInterval(pingTimer);
    if (pongTimer) clearTimeout(pongTimer);
    pingTimer = null;
    pongTimer = null;
  };

  const scheduleReconnect = () => {
    if (closed || reconnectTimer) return;
    const delay = Math.min(
      reconnectDelayMs * 2 ** reconnectAttempt,
      maxReconnectDelayMs,
    );
    reconnectAttempt += 1;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, delay);
  };

  const connect = () => {
    if (closed) return;
    clearHeartbeat();
    let active: RoomSocketLike;
    try {
      active = socketFactory(buildRoomWebSocketUrl(coupleId), [
        'timemate',
        `access-token.${accessToken}`,
      ]);
    } catch {
      scheduleReconnect();
      return;
    }
    socket = active;
    const onOpen = () => {
      if (closed || socket !== active) return;
      reconnectAttempt = 0;
      clearHeartbeat();
      if (typeof active.send === 'function' && heartbeatIntervalMs > 0) {
        pingTimer = setInterval(() => {
          if (closed || socket !== active) return;
          try {
            active.send?.('ping');
          } catch {
            active.close();
            return;
          }
          if (pongTimer) clearTimeout(pongTimer);
          pongTimer = setTimeout(() => {
            pongTimer = null;
            if (!closed && socket === active) active.close();
          }, pongTimeoutMs);
        }, heartbeatIntervalMs);
      }
    };
    const onMessage = (messageEvent: { data?: string }) => {
      if (pongTimer) {
        clearTimeout(pongTimer);
        pongTimer = null;
      }
      try {
        const parsed = JSON.parse(
          String(messageEvent.data),
        ) as RoomRealtimeEvent;
        if (
          parsed &&
          typeof parsed.type === 'string' &&
          parsed.type.startsWith('room.')
        ) {
          onEvent(parsed);
        }
      } catch {
        // Ignore non-JSON or pong frames
      }
    };
    // error/close 统一幂等 teardown：先摘 socket 再 close()，
    // 防 close() 同步再派发 error 时递归（同 dollLight CI 问题）。
    const onSocketDown = () => {
      if (socket !== active) return;
      clearHeartbeat();
      socket = null;
      scheduleReconnect();
      try {
        active.close();
      } catch {
        // 已关闭的 socket 忽略
      }
    };
    if (typeof active.addEventListener === 'function') {
      active.addEventListener('open', onOpen);
      active.addEventListener('message', onMessage);
      active.addEventListener('error', onSocketDown);
      active.addEventListener('close', onSocketDown);
    } else {
      active.onopen = onOpen;
      active.onmessage = onMessage;
    }
  };

  connect();

  return () => {
    closed = true;
    clearHeartbeat();
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    const closing = socket;
    socket = null;
    try {
      closing?.close();
    } catch {
      // Ignore already closed socket
    }
  };
}
