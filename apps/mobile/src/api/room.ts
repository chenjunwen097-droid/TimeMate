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

export function connectRoomLiveSocket(
  coupleId: string,
  accessToken: string,
  onEvent: (event: RoomRealtimeEvent) => void,
): () => void {
  if (typeof WebSocket === 'undefined') {
    return () => undefined;
  }
  const socket = new WebSocket(buildRoomWebSocketUrl(coupleId), [
    'timemate',
    `bearer.${accessToken}`,
  ]);

  let pingTimer: ReturnType<typeof setInterval> | null = null;
  socket.onopen = () => {
    pingTimer = setInterval(() => {
      if (socket.readyState === WebSocket.OPEN) {
        socket.send('ping');
      }
    }, 25000);
  };
  socket.onmessage = (messageEvent) => {
    try {
      const parsed = JSON.parse(String(messageEvent.data)) as RoomRealtimeEvent;
      if (parsed && typeof parsed.type === 'string' && parsed.type.startsWith('room.')) {
        onEvent(parsed);
      }
    } catch {
      // Ignore non-JSON or pong frames
    }
  };

  return () => {
    if (pingTimer) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
    try {
      socket.close();
    } catch {
      // Ignore already closed socket
    }
  };
}
