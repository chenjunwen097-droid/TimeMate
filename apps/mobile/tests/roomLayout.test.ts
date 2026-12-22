import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from '@jest/globals';
import { ROOM_LAYERS } from '../src/room/roomLayers';

const read = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8');

describe('room toast layout (wave 3)', () => {
  const room = read('app/room.tsx');

  test('toast lives inside the bottom dock flow, no fixed 118 offset', () => {
    expect(room).not.toContain('+ 118');
    const dockAt = room.indexOf('styles.bottomDock');
    const toastAt = room.indexOf('styles.toast', dockAt);
    expect(dockAt).toBeGreaterThan(-1);
    expect(toastAt).toBeGreaterThan(dockAt);
  });

  test('layer constants order toast above dock and hud', () => {
    expect(ROOM_LAYERS.toast).toBeGreaterThan(ROOM_LAYERS.dock);
    expect(ROOM_LAYERS.toast).toBeGreaterThan(ROOM_LAYERS.hud);
    expect(room).toContain('ROOM_LAYERS');
  });

  test('print success toast can jump to the photo wall and highlight', () => {
    expect(room).toContain('去照片墙看看');
    expect(room).toContain('highlightSlotIndex');
    expect(room).not.toContain('槽位 #');
  });

  test('top hud can shrink instead of overflowing', () => {
    expect(room).toContain('flexShrink: 1');
    expect(room).toContain('numberOfLines={1}');
  });

  test('no developer copy leaks into room surfaces', () => {
    for (const rel of [
      'app/room.tsx',
      'src/components/DarkroomPrintSheet.tsx',
      'src/components/PolaroidDetailSheet.tsx',
      'src/components/RoomAtmosphereSheet.tsx',
    ]) {
      const src = read(rel);
      expect(src).not.toContain('2400K');
      expect(src).not.toContain('mipmap');
      expect(src).not.toContain('槽位');
      expect(src).not.toContain('静态光影');
    }
  });

  test('sheets respect safe area, cap height and avoid the keyboard', () => {
    for (const rel of [
      'src/components/DarkroomPrintSheet.tsx',
      'src/components/PolaroidDetailSheet.tsx',
      'src/components/RoomAtmosphereSheet.tsx',
    ]) {
      const src = read(rel);
      expect(src).toContain('useSafeAreaInsets');
      expect(src).toContain('maxHeight');
    }
    expect(read('src/components/DarkroomPrintSheet.tsx')).toContain('KeyboardAwareScrollView');
    expect(read('src/components/PolaroidDetailSheet.tsx')).toContain('KeyboardAwareScrollView');
  });

  test('darkroom stage contains the lifted film frame', () => {
    const src = read('src/components/DarkroomPrintSheet.tsx');
    expect(src).toContain("overflow: 'hidden'");
    expect(src).not.toContain("overflow: 'visible'");
  });
});
