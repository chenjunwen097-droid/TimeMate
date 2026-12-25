/**
 * Pure domain module for the 3D Immersive Room, 30-slot shared photo wall,
 * darkroom print planning, `room.*` realtime event reduction, and lifecycle gating.
 *
 * Enforces `spec.md` §1.1, §2.3.11, §6 & PROTO-02 findings:
 * - Hard cap of 30 polaroid prints (`1..30`); never silently overwrites at 30/30.
 * - Non-destructive removal/replacement: leaves source memories, status cards, and chat photos untouched.
 * - Polaroid textures clamped to fit inside `512×384` (no mipmaps => `22.50 MiB < 30 MiB` delta).
 * - Immediate render-loop pause + single `leaveRoom()` per active session + idempotent `dispose()`.
 */

import type { RealtimeEventEnvelope, RoomAtmosphere } from '../contracts/api';
import { ROOM_ATMOSPHERE_ORDER } from '../room/roomConfig';

export const ROOM_PHOTO_WALL_LIMIT = 30;
export const POLAROID_TARGET_WIDTH = 512;
export const POLAROID_TARGET_HEIGHT = 384;
export const POLAROID_NOTE_MAX_CHARS = 120;

export function formatSlotTag(slotIndex: number): string {
  return String(slotIndex).padStart(2, '0');
}

export type DarkroomPrintSourceType = 'upload' | 'status_card' | 'memory';

export interface RoomPrintDto {
  id: string;
  slotIndex: number; // 1..30
  sourceType: DarkroomPrintSourceType;
  sourceId: string | null;
  photoUrl: string | null;
  thumbnailWidth: number;
  thumbnailHeight: number;
  note: string;
  authorId: string;
  createdAt: string;
}

export interface RoomSnapshot {
  atmosphere: RoomAtmosphere;
  prints: RoomPrintDto[];
  partnerInRoom: boolean;
  lastLampLitByUserId: string | null;
  lastLampLitAt: string | null;
  /** True when the last server refresh failed; prints may be stale. */
  syncStale?: boolean;
  syncError?: string | null;
}

/** Signed photo URLs live 120s server-side; re-sign with 30s to spare. */
export const SIGNED_URL_TTL_MS = 120_000;
export const SIGNED_URL_RENEW_MARGIN_MS = 30_000;

export interface SignedUrlCacheEntry {
  url: string;
  fingerprint: string;
  signedAtMs: number;
}

export function signedUrlCacheEntry(
  url: string,
  fingerprint: string,
  signedAtMs: number,
): SignedUrlCacheEntry {
  return { url, fingerprint, signedAtMs };
}

/**
 * Returns the cached signed URL only while it is safely inside its
 * validity window AND still belongs to the same print. A slot reused by
 * a different print (different fingerprint) never serves the old URL.
 */
export function getFreshSignedUrl(
  cache: ReadonlyMap<number, SignedUrlCacheEntry>,
  slotIndex: number,
  fingerprint: string,
  nowMs: number,
): string | null {
  const entry = cache.get(slotIndex);
  if (!entry || entry.fingerprint !== fingerprint) return null;
  if (nowMs - entry.signedAtMs > SIGNED_URL_TTL_MS - SIGNED_URL_RENEW_MARGIN_MS) return null;
  return entry.url;
}

/**
 * Whether a print's photo URL must be (re-)signed before handing it to an
 * <Image>. Signed URLs die after 120s while the print stays on the wall,
 * so a surface opened later (notes list, polaroid detail) must not reuse
 * the URL the 3D texture loaded with. A local file uri (pending or
 * guest-demo print) is never re-signed: the server slot may not hold this
 * print yet, and signing it would show whatever else occupies the slot.
 */
export function printPhotoNeedsResign(
  print: Pick<RoomPrintDto, 'photoUrl'>,
  freshCachedUrl: string | null,
): boolean {
  if (print.photoUrl && !/^https?:\/\//.test(print.photoUrl)) return false;
  return freshCachedUrl === null || print.photoUrl !== freshCachedUrl;
}

/** Stable identity of the print occupying a slot, for cache validation. */
export function printFingerprint(print: Pick<RoomPrintDto, 'createdAt' | 'authorId' | 'note'>): string {
  return `${print.createdAt}|${print.authorId}|${print.note}`;
}

/** Darkroom source ids are stored bare; memory items carry a kind prefix. */
export function normalizeDarkroomSourceId(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const prefixed = /^(status_card|memory|capsule|favorite_message):(.+)$/.exec(trimmed);
  return prefixed ? prefixed[2] : trimmed;
}

const MIME_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/**
 * Backend-accepted image extension for a mime type, or null when the
 * format cannot be stored as-is (HEIC/HEIF, unknown). Never guesses jpg:
 * a wrong extension fails server magic-byte checks silently downstream.
 */
export function imageExtensionForMime(mime: string | null | undefined): string | null {
  if (!mime) return null;
  return MIME_EXTENSIONS[mime.trim().toLowerCase()] ?? null;
}

const URI_EXTENSIONS: Record<string, string> = {
  jpg: 'jpg',
  jpeg: 'jpg',
  png: 'png',
  webp: 'webp',
};

/**
 * Extension for an album upload read from a file uri. Blob.type is
 * often empty for local files on Android, so fall back to the uri
 * extension; still never guesses (HEIC/extensionless stays null and
 * the caller shows the honest format message).
 */
export function imageExtensionForUpload(
  mime: string | null | undefined,
  uri: string | null | undefined,
): string | null {
  const fromMime = imageExtensionForMime(mime);
  if (fromMime) return fromMime;
  if (!uri) return null;
  const ext = uri.split('?')[0].split('.').pop()?.trim().toLowerCase();
  return ext ? (URI_EXTENSIONS[ext] ?? null) : null;
}

export type DarkroomCommitValidation =
  | { ok: true }
  | { ok: false; message: string };

/**
 * A print may only be committed with a real photo, and the same source
 * may not be hung twice (replacing its own slot is fine).
 */
export function validateDarkroomCommit(
  input: {
    sourceType: DarkroomPrintSourceType;
    sourceId: string | null;
    photoUrl: string | null;
    replaceSlotIndex?: number;
  },
  prints: readonly RoomPrintDto[],
): DarkroomCommitValidation {
  if (!input.photoUrl) {
    return {
      ok: false,
      message:
        input.sourceType === 'upload'
          ? '请先从手机相册选择一张照片'
          : '这条回忆没有照片，换一条有照片的试试',
    };
  }
  const sourceId = normalizeDarkroomSourceId(input.sourceId);
  if (sourceId) {
    const duplicate = prints.find(
      (p) =>
        normalizeDarkroomSourceId(p.sourceId) === sourceId &&
        p.slotIndex !== input.replaceSlotIndex,
    );
    if (duplicate) {
      return { ok: false, message: '这张照片已经在照片墙上了' };
    }
  }
  return { ok: true };
}

export interface RoomPrintPayload {
  wall_slot_index: number;
  source_type: DarkroomPrintSourceType;
  source_id: string | null;
  note: string;
  photo_object_key?: string;
  replace?: true;
}

export function buildRoomPrintPayload(input: {
  slotIndex: number;
  sourceType: DarkroomPrintSourceType;
  sourceId: string | null;
  note: string;
  photoObjectKey?: string;
  replace: boolean;
}): RoomPrintPayload {
  const payload: RoomPrintPayload = {
    wall_slot_index: input.slotIndex,
    source_type: input.sourceType,
    source_id: normalizeDarkroomSourceId(input.sourceId),
    note: input.note.trim().slice(0, POLAROID_NOTE_MAX_CHARS),
  };
  if (input.photoObjectKey) payload.photo_object_key = input.photoObjectKey;
  if (input.replace) payload.replace = true;
  return payload;
}

/**
 * Merges a server print list with local in-flight state so a refresh can
 * never erase work the server has not echoed back yet:
 * - pending (uploading) prints override the server row for their slot;
 * - confirmed prints are kept until their server row appears;
 * - pending removals hide the server row until the delete lands.
 */
export function reconcilePrints(
  serverPrints: readonly RoomPrintDto[],
  pendingPrints: readonly RoomPrintDto[],
  confirmedPrints: readonly RoomPrintDto[],
  pendingRemovalSlots: ReadonlySet<number>,
): RoomPrintDto[] {
  const bySlot = new Map<number, RoomPrintDto>();
  for (const p of serverPrints) {
    if (!pendingRemovalSlots.has(p.slotIndex)) bySlot.set(p.slotIndex, p);
  }
  for (const p of confirmedPrints) {
    if (!bySlot.has(p.slotIndex) && !pendingRemovalSlots.has(p.slotIndex)) {
      bySlot.set(p.slotIndex, p);
    }
  }
  for (const p of pendingPrints) {
    bySlot.set(p.slotIndex, p);
  }
  return sortBySlot([...bySlot.values()]);
}

export interface PlanPhotoWallAddInput {
  id: string;
  sourceType: DarkroomPrintSourceType;
  sourceId: string | null;
  photoUrl: string | null;
  width: number;
  height: number;
  note: string;
  authorId: string;
  createdAt?: string;
  replaceSlotIndex?: number;
}

export type PlanPhotoWallAddResult =
  | { status: 'added'; print: RoomPrintDto; nextPrints: RoomPrintDto[] }
  | {
      status: 'replaced';
      replacedPrint: RoomPrintDto;
      print: RoomPrintDto;
      nextPrints: RoomPrintDto[];
    }
  | { status: 'full_requires_choice'; existingPrints: RoomPrintDto[] };

export function createInitialRoomSnapshot(input?: {
  atmosphere?: RoomAtmosphere;
  prints?: RoomPrintDto[];
}): RoomSnapshot {
  return {
    atmosphere: input?.atmosphere ?? 'warm_lamp',
    prints: input?.prints ? sortBySlot(input.prints) : [],
    partnerInRoom: false,
    lastLampLitByUserId: null,
    lastLampLitAt: null,
  };
}

export function createDemoRoomPrints(): RoomPrintDto[] {
  const now = '2026-12-18T14:30:00.000Z';
  return [
    {
      id: 'demo-print-1',
      slotIndex: 1,
      sourceType: 'memory',
      sourceId: 'demo-mem-1',
      photoUrl: null,
      thumbnailWidth: POLAROID_TARGET_WIDTH,
      thumbnailHeight: POLAROID_TARGET_HEIGHT,
      note: '今晚窗外很安静，想和你坐在这盏灯下。',
      authorId: 'guest-sandbox',
      createdAt: now,
    },
    {
      id: 'demo-print-2',
      slotIndex: 2,
      sourceType: 'status_card',
      sourceId: 'demo-sc-2',
      photoUrl: null,
      thumbnailWidth: POLAROID_TARGET_WIDTH,
      thumbnailHeight: POLAROID_TARGET_HEIGHT,
      note: '刚泡了一杯热红茶，给你留了一半月光。',
      authorId: 'partner-demo',
      createdAt: '2026-12-18T13:10:00.000Z',
    },
    {
      id: 'demo-print-3',
      slotIndex: 5,
      sourceType: 'memory',
      sourceId: 'demo-mem-3',
      photoUrl: null,
      thumbnailWidth: POLAROID_TARGET_WIDTH,
      thumbnailHeight: POLAROID_TARGET_HEIGHT,
      note: '“能好好表达，也能安心沉默。”',
      authorId: 'guest-sandbox',
      createdAt: '2026-12-17T22:45:00.000Z',
    },
    {
      id: 'demo-print-4',
      slotIndex: 12,
      sourceType: 'upload',
      sourceId: null,
      photoUrl: null,
      thumbnailWidth: POLAROID_TARGET_WIDTH,
      thumbnailHeight: POLAROID_TARGET_HEIGHT,
      note: '下次见面一起去洗这卷 35mm 胶片。',
      authorId: 'partner-demo',
      createdAt: '2026-12-16T19:00:00.000Z',
    },
  ];
}

function sortBySlot(prints: readonly RoomPrintDto[]): RoomPrintDto[] {
  return [...prints].sort((a, b) => a.slotIndex - b.slotIndex);
}

/** Scales any input image down to fit inside `512×384` (no-mip budget = 22.50 MiB for 30 slots). */
export function clampPolaroidDimensions(
  rawWidth: number,
  rawHeight: number,
): { width: number; height: number } {
  const safeW = Math.max(1, Math.round(rawWidth));
  const safeH = Math.max(1, Math.round(rawHeight));
  const scale = Math.min(1, POLAROID_TARGET_WIDTH / safeW, POLAROID_TARGET_HEIGHT / safeH);
  return {
    width: Math.max(1, Math.round(safeW * scale)),
    height: Math.max(1, Math.round(safeH * scale)),
  };
}

function findLowestFreeSlot(prints: readonly RoomPrintDto[]): number | null {
  const used = new Set(prints.map((p) => p.slotIndex));
  for (let slot = 1; slot <= ROOM_PHOTO_WALL_LIMIT; slot += 1) {
    if (!used.has(slot)) return slot;
  }
  return null;
}

function buildPrintDto(
  slotIndex: number,
  input: PlanPhotoWallAddInput,
  dims: { width: number; height: number },
  note: string,
  createdAt: string,
): RoomPrintDto {
  return {
    id: input.id,
    slotIndex,
    sourceType: input.sourceType,
    sourceId: input.sourceId,
    photoUrl: input.photoUrl,
    thumbnailWidth: dims.width,
    thumbnailHeight: dims.height,
    note,
    authorId: input.authorId,
    createdAt,
  };
}

export function planPhotoWallAdd(
  prints: readonly RoomPrintDto[],
  input: PlanPhotoWallAddInput,
): PlanPhotoWallAddResult {
  const dims = clampPolaroidDimensions(input.width, input.height);
  const note = input.note.trim().slice(0, POLAROID_NOTE_MAX_CHARS);
  const createdAt = input.createdAt ?? new Date().toISOString();

  if (input.replaceSlotIndex !== undefined) {
    const targetIdx = prints.findIndex((p) => p.slotIndex === input.replaceSlotIndex);
    if (
      input.replaceSlotIndex < 1 ||
      input.replaceSlotIndex > ROOM_PHOTO_WALL_LIMIT ||
      targetIdx < 0
    ) {
      return { status: 'full_requires_choice', existingPrints: sortBySlot(prints) };
    }
    const replacedPrint = prints[targetIdx];
    const print = buildPrintDto(input.replaceSlotIndex, input, dims, note, createdAt);
    const nextPrints = prints.map((p, idx) => (idx === targetIdx ? print : p));
    return { status: 'replaced', replacedPrint, print, nextPrints: sortBySlot(nextPrints) };
  }

  if (prints.length >= ROOM_PHOTO_WALL_LIMIT) {
    return { status: 'full_requires_choice', existingPrints: sortBySlot(prints) };
  }

  const slotIndex = findLowestFreeSlot(prints);
  if (slotIndex === null) {
    return { status: 'full_requires_choice', existingPrints: sortBySlot(prints) };
  }

  const print = buildPrintDto(slotIndex, input, dims, note, createdAt);
  return { status: 'added', print, nextPrints: sortBySlot([...prints, print]) };
}

/**
 * Removes ONLY the polaroid entry from the shared wall.
 * Original chat messages, status cards, and common memories stay intact.
 */
export function removePhotoWallPrint(
  prints: readonly RoomPrintDto[],
  slotIndex: number,
): { removed: RoomPrintDto | null; nextPrints: RoomPrintDto[] } {
  const target = prints.find((p) => p.slotIndex === slotIndex) ?? null;
  if (!target) {
    return { removed: null, nextPrints: sortBySlot(prints) };
  }
  return {
    removed: target,
    nextPrints: sortBySlot(prints.filter((p) => p.slotIndex !== slotIndex)),
  };
}

export function applyRoomRealtimeEvent(
  snapshot: RoomSnapshot,
  event: RealtimeEventEnvelope<unknown>,
): RoomSnapshot {
  const payload = (event.payload ?? {}) as Record<string, unknown>;
  switch (event.type) {
    case 'room.copresence':
      return {
        ...snapshot,
        partnerInRoom: Boolean(payload.partnerInRoom ?? payload.partner_in_room),
      };
    case 'room.atmosphere_updated': {
      const atmosphere = payload.atmosphere;
      if (
        typeof atmosphere === 'string' &&
        (ROOM_ATMOSPHERE_ORDER as readonly string[]).includes(atmosphere)
      ) {
        return { ...snapshot, atmosphere: atmosphere as RoomAtmosphere };
      }
      return snapshot;
    }
    case 'room.lamp_resonance':
      return {
        ...snapshot,
        lastLampLitByUserId: typeof payload.byUserId === 'string' ? payload.byUserId : null,
        lastLampLitAt: typeof payload.at === 'string' ? payload.at : event.timestamp,
      };
    case 'room.print_added': {
      const raw = payload.print as (Partial<RoomPrintDto> & Record<string, unknown>) | undefined;
      const slotIndex = Number(raw?.slotIndex ?? raw?.slot_index ?? payload.wallSlotIndex);
      if (!raw || !Number.isInteger(slotIndex) || slotIndex < 1 || slotIndex > ROOM_PHOTO_WALL_LIMIT) {
        return snapshot;
      }
      const existing = snapshot.prints.find((p) => p.slotIndex === slotIndex);
      const print: RoomPrintDto = {
        id: typeof raw.id === 'string' ? raw.id : (existing?.id ?? `slot-${slotIndex}`),
        slotIndex,
        sourceType:
          raw.sourceType === 'status_card' || raw.sourceType === 'memory'
            ? raw.sourceType
            : 'upload',
        sourceId: normalizeDarkroomSourceId(
          typeof raw.sourceId === 'string' ? raw.sourceId : null,
        ),
        // The event carries no signed URL; keep the one already on screen
        // for the same print instead of blanking it until the next refresh.
        photoUrl:
          typeof raw.photoUrl === 'string' && raw.photoUrl
            ? raw.photoUrl
            : (existing?.photoUrl ?? null),
        thumbnailWidth: POLAROID_TARGET_WIDTH,
        thumbnailHeight: POLAROID_TARGET_HEIGHT,
        note: typeof raw.note === 'string' ? raw.note : '',
        authorId: typeof raw.authorId === 'string' ? raw.authorId : '',
        createdAt:
          typeof raw.createdAt === 'string'
            ? raw.createdAt
            : typeof raw.created_at === 'number'
              ? new Date(raw.created_at * 1000).toISOString()
              : (existing?.createdAt ?? event.timestamp),
      };
      const withoutSlot = snapshot.prints.filter((p) => p.slotIndex !== slotIndex);
      return { ...snapshot, prints: sortBySlot([...withoutSlot, print]) };
    }
    case 'room.print_note_updated': {
      const slotIndex = Number(payload.slotIndex ?? payload.wall_slot_index);
      if (!Number.isInteger(slotIndex) || typeof payload.note !== 'string') return snapshot;
      return {
        ...snapshot,
        prints: snapshot.prints.map((p) =>
          p.slotIndex === slotIndex ? { ...p, note: payload.note as string } : p,
        ),
      };
    }
    case 'room.print_removed': {
      const slotIndex = Number(payload.slotIndex ?? payload.wall_slot_index);
      if (!Number.isInteger(slotIndex)) return snapshot;
      return {
        ...snapshot,
        prints: removePhotoWallPrint(snapshot.prints, slotIndex).nextPrints,
      };
    }
    default:
      return snapshot;
  }
}

export interface RoomLifecycleHooks {
  initialAppState?: string;
  onPause: () => void;
  onResume: () => void;
  onLeaveRoom: () => void;
  onDispose: () => void;
}

/**
 * Guarantees immediate render-loop pause, single `leaveRoom()` per active session,
 * and idempotent `dispose()` on focus loss, backgrounding, or unmount (`spec.md` §1.1).
 */
export function createRoomLifecycleController(hooks: RoomLifecycleHooks) {
  let focused = false;
  let appActive = (hooks.initialAppState ?? 'active') === 'active';
  let running = false;
  let disposed = false;

  const sync = () => {
    if (disposed) return;
    const shouldRun = focused && appActive;
    if (shouldRun && !running) {
      running = true;
      hooks.onResume();
    } else if (!shouldRun && running) {
      running = false;
      hooks.onPause();
      hooks.onLeaveRoom();
    }
  };

  return {
    onFocus() {
      focused = true;
      sync();
    },
    onBlur() {
      focused = false;
      sync();
    },
    onAppStateChange(state: string) {
      appActive = state === 'active';
      sync();
    },
    dispose() {
      if (disposed) return;
      if (running) {
        running = false;
        hooks.onPause();
        hooks.onLeaveRoom();
      }
      disposed = true;
      hooks.onDispose();
    },
  };
}
