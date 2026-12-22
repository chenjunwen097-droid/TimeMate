import { describe, expect, test } from '@jest/globals';
import {
  applyRoomRealtimeEvent,
  buildRoomPrintPayload,
  createInitialRoomSnapshot,
  getFreshSignedUrl,
  imageExtensionForMime,
  normalizeDarkroomSourceId,
  reconcilePrints,
  signedUrlCacheEntry,
  validateDarkroomCommit,
  type RoomPrintDto,
} from '../src/state/room';

const print = (slotIndex: number, extra: Partial<RoomPrintDto> = {}): RoomPrintDto => ({
  id: `p${slotIndex}`,
  slotIndex,
  sourceType: 'upload',
  sourceId: null,
  photoUrl: `https://example.com/${slotIndex}.jpg`,
  thumbnailWidth: 512,
  thumbnailHeight: 384,
  note: '',
  authorId: 'me',
  createdAt: '2026-12-22T00:00:00.000Z',
  ...extra,
});

describe('darkroom commit validation (wave 1)', () => {
  test('no-photo memory cannot be committed', () => {
    const res = validateDarkroomCommit(
      { sourceType: 'memory', sourceId: 'card-1', photoUrl: null },
      [],
    );
    expect(res.ok).toBe(false);
  });

  test('upload without a photo cannot be committed', () => {
    expect(
      validateDarkroomCommit({ sourceType: 'upload', sourceId: null, photoUrl: null }, []).ok,
    ).toBe(false);
  });

  test('same source already on the wall is a duplicate', () => {
    const res = validateDarkroomCommit(
      { sourceType: 'memory', sourceId: 'card-1', photoUrl: 'https://x/y.jpg' },
      [print(3, { sourceType: 'memory', sourceId: 'card-1' })],
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.message).toContain('已经在照片墙上');
  });

  test('replacing the same source onto its own slot is allowed', () => {
    const res = validateDarkroomCommit(
      { sourceType: 'memory', sourceId: 'card-1', photoUrl: 'https://x/y.jpg', replaceSlotIndex: 3 },
      [print(3, { sourceType: 'memory', sourceId: 'card-1' })],
    );
    expect(res.ok).toBe(true);
  });

  test('source ids are normalized to the bare id', () => {
    expect(normalizeDarkroomSourceId('status_card:abc')).toBe('abc');
    expect(normalizeDarkroomSourceId('memory:abc')).toBe('abc');
    expect(normalizeDarkroomSourceId('abc')).toBe('abc');
    expect(normalizeDarkroomSourceId(null)).toBeNull();
    expect(normalizeDarkroomSourceId('')).toBeNull();
  });
});

describe('image extension by mime (wave 1)', () => {
  test('supported mimes map to backend extensions', () => {
    expect(imageExtensionForMime('image/jpeg')).toBe('jpg');
    expect(imageExtensionForMime('image/png')).toBe('png');
    expect(imageExtensionForMime('image/webp')).toBe('webp');
  });

  test('heic/heif and unknown types are rejected, never guessed as jpg', () => {
    expect(imageExtensionForMime('image/heic')).toBeNull();
    expect(imageExtensionForMime('image/heif')).toBeNull();
    expect(imageExtensionForMime('application/octet-stream')).toBeNull();
    expect(imageExtensionForMime('')).toBeNull();
  });
});

describe('room print payload (wave 1)', () => {
  test('replace carries replace flag and source_id', () => {
    const payload = buildRoomPrintPayload({
      slotIndex: 2,
      sourceType: 'memory',
      sourceId: 'status_card:card-9',
      note: 'hi',
      replace: true,
    });
    expect(payload).toMatchObject({
      wall_slot_index: 2,
      source_type: 'memory',
      source_id: 'card-9',
      note: 'hi',
      replace: true,
    });
  });

  test('fresh add does not claim replace', () => {
    const payload = buildRoomPrintPayload({
      slotIndex: 2,
      sourceType: 'upload',
      sourceId: null,
      note: '',
      photoObjectKey: 'c/u/image/abc.jpg',
      replace: false,
    });
    expect(payload.replace).toBeUndefined();
    expect(payload.photo_object_key).toBe('c/u/image/abc.jpg');
  });
});

describe('signed url cache expiry (wave 2)', () => {
  test('fresh entry is reused, near-expiry entry is not', () => {
    const cache = new Map([[2, signedUrlCacheEntry('https://x/2', 'fp-a', 1_000)]]);
    // Signed at t=1000 with 120s validity.
    expect(getFreshSignedUrl(cache, 2, 'fp-a', 1_000 + 60_000)).toBe('https://x/2');
    expect(getFreshSignedUrl(cache, 2, 'fp-a', 1_000 + 100_000)).toBeNull();
    expect(getFreshSignedUrl(cache, 2, 'fp-a', 1_000 + 200_000)).toBeNull();
  });

  test('a different print in the same slot never hits the old entry', () => {
    const cache = new Map([[2, signedUrlCacheEntry('https://x/old', 'fp-old', 1_000)]]);
    expect(getFreshSignedUrl(cache, 2, 'fp-new', 2_000)).toBeNull();
  });
});

describe('reconcile prints (wave 2)', () => {
  test('pending optimistic print survives a stale server list', () => {
    const merged = reconcilePrints([print(1)], [print(2)], [], new Set());
    expect(merged.map((p) => p.slotIndex)).toEqual([1, 2]);
  });

  test('confirmed print is kept until the server row appears, then server wins', () => {
    const confirmed = print(2, { note: 'local' });
    expect(reconcilePrints([print(1)], [], [confirmed], new Set()).map((p) => p.slotIndex)).toEqual([1, 2]);
    const serverRow = print(2, { note: 'server', photoUrl: null });
    const merged = reconcilePrints([print(1), serverRow], [], [confirmed], new Set());
    expect(merged.find((p) => p.slotIndex === 2)?.note).toBe('server');
  });

  test('pending removal hides the server row until confirmed', () => {
    const merged = reconcilePrints([print(1), print(2)], [], [], new Set([2]));
    expect(merged.map((p) => p.slotIndex)).toEqual([1]);
  });
});

describe('room realtime events (wave 2)', () => {
  const base = createInitialRoomSnapshot({ prints: [print(2)] });

  test('print_added with null photoUrl keeps the existing signed url', () => {
    const next = applyRoomRealtimeEvent(base, {
      type: 'room.print_added',
      seq: 1,
      timestamp: '2026-12-22T00:00:00.000Z',
      payload: { print: { ...print(2), photoUrl: null, note: 'new' } },
    } as never);
    expect(next.prints[0].photoUrl).toBe('https://example.com/2.jpg');
    expect(next.prints[0].note).toBe('new');
  });

  test('print_added rejects out-of-range slots', () => {
    const next = applyRoomRealtimeEvent(base, {
      type: 'room.print_added',
      seq: 1,
      timestamp: '2026-12-22T00:00:00.000Z',
      payload: { print: print(999) },
    } as never);
    expect(next.prints.map((p) => p.slotIndex)).toEqual([2]);
  });

  test('copresence reads partner_in_room and print_removed reads wall_slot_index', () => {
    const present = applyRoomRealtimeEvent(base, {
      type: 'room.copresence',
      seq: 1,
      timestamp: '2026-12-22T00:00:00.000Z',
      payload: { partner_in_room: true },
    } as never);
    expect(present.partnerInRoom).toBe(true);
    const removed = applyRoomRealtimeEvent(base, {
      type: 'room.print_removed',
      seq: 2,
      timestamp: '2026-12-22T00:00:00.000Z',
      payload: { wall_slot_index: 2 },
    } as never);
    expect(removed.prints).toEqual([]);
  });
});
