import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from '@jest/globals';
import {
  HOME_STATUS_CARD_HEIGHT,
  HOME_STATUS_PAIR_PHOTO_SIZE,
  HOME_STATUS_SINGLE_PHOTO_SIZE,
} from '../src/state/statusCard';

const ROOT = join(__dirname, '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

describe('home status card old layout, fixed height (no jump)', () => {
  test('card height is fixed 120 and photo sizes match old layout', () => {
    expect(HOME_STATUS_CARD_HEIGHT).toBe(120);
    expect(HOME_STATUS_SINGLE_PHOTO_SIZE).toBe(88);
    expect(HOME_STATUS_PAIR_PHOTO_SIZE).toBe(60);
  });

  test('empty/single/pair all use the same fixed height constant', () => {
    const src = read('app/(tabs)/index.tsx');
    for (const style of ['emptyStatusCard', 'singleStatusCard', 'pairStatusCard']) {
      expect(src).toMatch(
        new RegExp(`${style}: \\{[^}]*height: HOME_STATUS_CARD_HEIGHT`),
      );
    }
    // No minHeight-driven growth on the status section (old minHeight:120
    // let content stretch the card and pushed modules below it).
    expect(src).not.toMatch(/emptyStatusCard: \{[^}]*minHeight/);
    expect(src).not.toMatch(/singleStatusCard: \{[^}]*minHeight/);
    expect(src).not.toMatch(/pairStatusCard: \{[^}]*minHeight/);
  });

  test('single card reuses old layout: avatar+name+remaining, mood pill, note, heart, photo', () => {
    const src = read('app/(tabs)/index.tsx');
    expect(src).toContain('statusAvatarSingle');
    expect(src).toContain('statusMoodPill');
    expect(src).toContain('statusHeartWrap');
    expect(src).toContain("rotate: '-10deg'");
    expect(src).toContain('partnerNickname');
    expect(src).toContain('partnerAvatarUrl');
  });

  test('photo is fixed rounded square cover crop; no photo shows emotion art same size', () => {
    const src = read('app/(tabs)/index.tsx');
    expect(src).toMatch(/singleThumb: \{[^}]*width: HOME_STATUS_SINGLE_PHOTO_SIZE/);
    expect(src).toMatch(/singleThumb: \{[^}]*height: HOME_STATUS_SINGLE_PHOTO_SIZE/);
    expect(src).toMatch(/singleThumb: \{[^}]*borderRadius: 14/);
    expect(src).toMatch(/pairThumb: \{[^}]*width: HOME_STATUS_PAIR_PHOTO_SIZE/);
    expect(src).toContain('resizeMode="cover"');
    // Emotion placeholder occupies the same box instead of a blank spacer.
    expect(src).toContain('statusEmotionPlaceholder');
    expect(src).not.toContain('<View style={styles.singleThumb} />');
    expect(src).not.toContain('<View style={styles.pairThumb} />');
  });

  test('detail modal still shows full adaptive photo', () => {
    const src = read('app/(tabs)/index.tsx');
    expect(src).toContain('AdaptiveStatusPhoto');
    expect(src).toContain('状态卡片大图');
  });

  test('the notice reserves a minimum height but can grow with text', () => {
    const src = read('app/(tabs)/index.tsx');
    expect(src).toContain('minHeight: pearl.noticeHeight');
    expect(src).not.toContain('height: noticeHeight');
    expect(src).not.toMatch(/noticeCard: \{[^}]*minHeight/);
  });
});
