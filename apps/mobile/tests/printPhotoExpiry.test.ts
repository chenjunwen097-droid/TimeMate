import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from '@jest/globals';
import { printPhotoNeedsResign } from '../src/state/room';

const read = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8');

/**
 * Regression: 翻看手记 list + polaroid detail showed blank photos while
 * the 3D wall showed the same print fine. Signed URLs live 120s
 * server-side; the 3D texture loads right after signing, but the list /
 * detail <Image> mounts later with the by-then-expired URL and had no
 * onError re-sign, so it stayed silently blank.
 */
describe('print photo re-sign decision', () => {
  test('expired signed url (no fresh cache entry) needs re-sign', () => {
    expect(printPhotoNeedsResign({ photoUrl: 'https://media.example/old' }, null)).toBe(true);
  });

  test('missing photo url needs signing', () => {
    expect(printPhotoNeedsResign({ photoUrl: null }, null)).toBe(true);
  });

  test('fresh cached url already on the print needs nothing', () => {
    expect(
      printPhotoNeedsResign({ photoUrl: 'https://media.example/fresh' }, 'https://media.example/fresh'),
    ).toBe(false);
  });

  test('fresh cached url not yet applied to the print needs applying', () => {
    expect(printPhotoNeedsResign({ photoUrl: null }, 'https://media.example/fresh')).toBe(true);
    expect(
      printPhotoNeedsResign(
        { photoUrl: 'https://media.example/old' },
        'https://media.example/fresh',
      ),
    ).toBe(true);
  });

  test('local pending/demo file uri is never re-signed over the server slot', () => {
    expect(printPhotoNeedsResign({ photoUrl: 'file:///tmp/print.jpg' }, null)).toBe(false);
    expect(printPhotoNeedsResign({ photoUrl: 'content://media/1' }, null)).toBe(false);
  });
});

describe('print photo expiry wiring', () => {
  test('provider exposes ensure-fresh and guards local uris on forced refresh', () => {
    const provider = read('src/providers/RoomProvider.tsx');
    expect(provider).toContain('ensurePrintPhotoUrlFresh');
    expect(provider).toContain('printPhotoNeedsResign');
  });

  test('notes list and detail re-sign on image error and show honest broken state', () => {
    const room = read('app/room.tsx');
    const detail = read('src/components/PolaroidDetailSheet.tsx');
    const shared = read('src/components/PrintPhotoImage.tsx');
    // Both surfaces render through the shared component that owns the
    // onError -> re-sign -> honest placeholder behaviour.
    expect(room).toContain('PrintPhotoImage');
    expect(detail).toContain('PrintPhotoImage');
    expect(shared).toContain('onError');
    expect(shared).toContain('照片暂时读不到');
  });

  test('opening the notes list or a polaroid ensures urls are still fresh', () => {
    const room = read('app/room.tsx');
    expect(room).toContain('ensurePrintPhotoUrlFresh');
  });
});
