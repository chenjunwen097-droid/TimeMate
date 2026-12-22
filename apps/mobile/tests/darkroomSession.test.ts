import { describe, expect, test } from '@jest/globals';
import {
  createDarkroomSession,
  darkroomMemoryChoices,
  reduceDarkroomSession,
} from '../src/state/darkroomSession';
import { applyFilmNegativePixel, FILM_NEGATIVE_MATRIX } from '../src/room/filmNegative';
import type { RoomPrintDto } from '../src/state/room';

describe('darkroom session reset table (wave 4)', () => {
  test('close resets every draft field', () => {
    let s = createDarkroomSession();
    s = reduceDarkroomSession(s, {
      type: 'selectUpload',
      photoUrl: 'data:image/jpeg;base64,xx',
      width: 800,
      height: 600,
    });
    s = reduceDarkroomSession(s, { type: 'setNote', note: 'hello' });
    s = reduceDarkroomSession(s, { type: 'setHeldToLight', held: true });
    s = reduceDarkroomSession(s, { type: 'close' });
    expect({ ...s, commitGeneration: 0 }).toEqual(createDarkroomSession());
  });

  test('switching tab clears selection and note but keeps nothing stale', () => {
    let s = createDarkroomSession();
    s = reduceDarkroomSession(s, {
      type: 'selectMemory',
      sourceId: 'card-1',
      photoUrl: 'https://x/1.jpg',
      suggestedNote: 'from memory',
    });
    expect(s.note).toBe('from memory');
    s = reduceDarkroomSession(s, { type: 'switchTab', sourceType: 'upload' });
    expect(s.selectedSourceId).toBeNull();
    expect(s.photoUrl).toBeNull();
    expect(s.note).toBe('');
    expect(s.heldToLight).toBe(false);
  });

  test('selecting another memory resets held-to-light and replaces note', () => {
    let s = createDarkroomSession();
    s = reduceDarkroomSession(s, {
      type: 'selectMemory',
      sourceId: 'card-1',
      photoUrl: 'https://x/1.jpg',
      suggestedNote: 'one',
    });
    s = reduceDarkroomSession(s, { type: 'setHeldToLight', held: true });
    s = reduceDarkroomSession(s, {
      type: 'selectMemory',
      sourceId: 'card-2',
      photoUrl: 'https://x/2.jpg',
      suggestedNote: 'two',
    });
    expect(s.heldToLight).toBe(false);
    expect(s.note).toBe('two');
    expect(s.selectedSourceId).toBe('card-2');
  });

  test('cancel during developing invalidates the in-flight commit', () => {
    let s = createDarkroomSession();
    s = reduceDarkroomSession(s, { type: 'beginCommit' });
    const generation = s.commitGeneration;
    expect(s.developing).toBe(true);
    s = reduceDarkroomSession(s, { type: 'close' });
    expect(s.developing).toBe(false);
    expect(s.commitGeneration).not.toBe(generation);
  });
});

describe('darkroom memory choices (wave 4)', () => {
  const print = (sourceId: string): RoomPrintDto => ({
    id: 'p1',
    slotIndex: 1,
    sourceType: 'memory',
    sourceId,
    photoUrl: 'https://x/p.jpg',
    thumbnailWidth: 512,
    thumbnailHeight: 384,
    note: '',
    authorId: 'me',
    createdAt: '2026-12-22T00:00:00.000Z',
  });

  test('only photo entries, no truncation, duplicates marked', () => {
    const items = Array.from({ length: 12 }, (_, i) => ({
      id: `status_card:card-${i}`,
      sourceId: `card-${i}`,
      body: `memory ${i}`,
      photoUrl: i === 3 ? null : `https://x/${i}.jpg`,
    }));
    const choices = darkroomMemoryChoices(items, [print('card-5')]);
    expect(choices).toHaveLength(11);
    expect(choices.find((c) => c.sourceId === 'card-5')?.alreadyOnWall).toBe(true);
    expect(choices.find((c) => c.sourceId === 'card-4')?.alreadyOnWall).toBe(false);
    expect(choices[choices.length - 1].sourceId).toBe('card-11');
  });
});

describe('film negative matrix (wave 4)', () => {
  test('bright sky becomes dark warm-orange negative, dark becomes bright', () => {
    const bright = applyFilmNegativePixel(240, 240, 240);
    const dark = applyFilmNegativePixel(10, 10, 10);
    expect(bright.r).toBeLessThan(dark.r);
    expect(bright.r).toBeGreaterThan(bright.g);
    expect(bright.g).toBeGreaterThan(bright.b);
    expect(dark.r).toBeGreaterThan(200);
  });

  test('matrix is a 4x5 feColorMatrix value list', () => {
    expect(FILM_NEGATIVE_MATRIX.trim().split(/\s+/)).toHaveLength(20);
  });
});
