import { describe, expect, test } from '@jest/globals';
import { EMOTION_KEYS } from '../src/assets/placeholderSpec';
import {
  EMOTION_FACE_FALLBACKS,
  resolveStatusCardAvatar,
} from '../src/state/statusCardVisuals';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const MOBILE_ROOT = join(__dirname, '..');

function readScreen(relativePath: string): string {
  return readFileSync(join(MOBILE_ROOT, relativePath), 'utf8');
}

describe('Status card visual fallbacks', () => {
  test('every mood has a visible face fallback when its illustration is still loading or fails', () => {
    expect(Object.keys(EMOTION_FACE_FALLBACKS)).toHaveLength(EMOTION_KEYS.length);
    for (const emotion of EMOTION_KEYS) {
      expect(EMOTION_FACE_FALLBACKS[emotion]).toMatch(/\S/);
    }
  });

  test('uploaded profile avatar takes precedence over the initial and falls back on image failure', () => {
    expect(resolveStatusCardAvatar('https://media.example/avatar.jpg', '汶')).toEqual({
      kind: 'image',
      uri: 'https://media.example/avatar.jpg',
    });
    expect(resolveStatusCardAvatar('https://media.example/avatar.jpg', '汶', true)).toEqual({
      kind: 'fallback',
      glyph: '汶',
    });
    expect(resolveStatusCardAvatar(null, '汶')).toEqual({ kind: 'fallback', glyph: '汶' });
  });

  test('editor and preview use the same emotion and uploaded-avatar presenters', () => {
    for (const path of ['app/emotion/card.tsx', 'app/emotion/card-preview.tsx']) {
      const source = readScreen(path);
      expect(source).toContain('StatusCardEmotionIcon');
      expect(source).toContain('StatusCardAuthorAvatar');
    }
    expect(readScreen('app/emotion/card.tsx')).toContain(
      "avatarUrl={tier === 'guest' ? null : user?.avatarUrl}",
    );
    expect(readScreen('app/emotion/card-preview.tsx')).toContain(
      'avatarUrl={isGuest ? null : user?.avatarUrl}',
    );
  });

  test('home status avatar and emotion illustrations use the same fallbacks', () => {
    const home = readScreen('app/(tabs)/index.tsx');
    expect(home).toContain('StatusCardAuthorAvatar');
    expect(home).toContain('StatusCardEmotionIcon');
    expect(home).not.toContain('EMOTION_ASSETS');
  });

  test('common memories emotion illustration uses the emoji fallback presenter', () => {
    const memories = readScreen('app/memories.tsx');
    expect(memories).toContain('StatusCardEmotionIcon');
    expect(memories).not.toContain('EMOTION_ASSETS');
  });
});
