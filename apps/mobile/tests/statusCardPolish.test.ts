import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from '@jest/globals';
import { EMOTION_KEYS } from '../src/assets/placeholderSpec';

const ROOT = join(__dirname, '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

describe('status card polish (device feedback)', () => {
  test('emotion assets are smoothed 320px renders', () => {
    for (const key of EMOTION_KEYS) {
      const buf = readFileSync(join(ROOT, 'assets', `emotions/${key}.png`));
      expect(buf.readUInt32BE(16)).toBe(320);
      expect(buf.readUInt32BE(20)).toBe(320);
    }
  });
  test('home status section drops connected line, thumbs bigger, fixed card height', () => {
    const src = read('app/(tabs)/index.tsx');
    expect(src).not.toContain('已连接 · 48 小时后下线');
    // Superseded by old-layout fixed-height card: pair 60 / single 88,
    // empty/single/pair all HOME_STATUS_CARD_HEIGHT (120).
    expect(src).toMatch(/pairThumb: \{[^}]*width: HOME_STATUS_PAIR_PHOTO_SIZE/);
    expect(src).toMatch(/singleThumb: \{[^}]*width: HOME_STATUS_SINGLE_PHOTO_SIZE/);
    expect(src).toMatch(/pairStatusCard: \{[^}]*height: HOME_STATUS_CARD_HEIGHT/);
    expect(src).toMatch(/singleStatusCard: \{[^}]*height: HOME_STATUS_CARD_HEIGHT/);
    expect(src).toMatch(/emptyStatusCard: \{[^}]*height: HOME_STATUS_CARD_HEIGHT/);
  });
  test('danger button background is opaque in both modes', () => {
    const src = read('src/theme/tokens.ts');
    const bgs = [...src.matchAll(/dangerBg: '([^']+)'/g)].map((m) => m[1]);
    expect(bgs).toHaveLength(2);
    for (const bg of bgs) expect(bg).toMatch(/^#[0-9A-Fa-f]{6}$/);
  });
  test('editor asks to keep unsent draft on exit', () => {
    const src = read('app/emotion/card.tsx');
    expect(src).toContain('保留当前内容');
    expect(src).toContain('不保留');
    expect(src).toContain('handleExit');
  });
});
