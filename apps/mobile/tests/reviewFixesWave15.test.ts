import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from '@jest/globals';

import { getPearlHomeLayout } from '../src/theme/homeArtifact';

const MOBILE_ROOT = join(__dirname, '..');

function readSrc(relativePath: string): string {
  return readFileSync(join(MOBILE_ROOT, relativePath), 'utf8');
}

function styleNumber(src: string, styleName: string, prop: string): number {
  const block = src.match(new RegExp(`${styleName}: \\{([^}]*)\\}`));
  const value = block?.[1].match(new RegExp(`${prop}: (\\d+)`));
  if (!value) throw new Error(`missing ${styleName}.${prop}`);
  return Number(value[1]);
}

describe('wave1.5 review/screenshot fixes', () => {
  test('home hero subtitle fits on one line at 390dp without ellipsis', () => {
    const src = readSrc('app/(tabs)/index.tsx');
    expect(src).toContain('选一张照片和心情，分享你的状态');
    // adjustsFontSizeToFit is ignored on Web (ellipsizes instead of
    // shrinking), so the layout itself must leave room for the full text.
    const subtitle = src.match(/<Text\b([^>]*)>\s*选一张照片和心情/);
    expect(subtitle?.[1]).toContain('styles.pearlCaption');
    expect(subtitle?.[1]).not.toMatch(/adjustsFontSizeToFit|numberOfLines/);
    const scrollPad = styleNumber(src, 'scroll', 'paddingHorizontal') * 2;
    const { heroPadding, heroGap, heroArtWidth, stackHero } = getPearlHomeLayout(390, 1, 749);
    expect(stackHero).toBe(false);
    const font = Number(src.match(/pearlCaption: \{[^}]*fontSize: ([\d.]+)/)?.[1]);
    const textWidth = 390 - 2 - scrollPad - 2 * heroPadding - heroGap - heroArtWidth;
    expect(textWidth).toBeGreaterThanOrEqual('选一张照片和心情，分享你的状态'.length * font);
  });

  test('AppButton computes its style contract once per render', () => {
    const src = readSrc('src/components/Buttons.tsx');
    const calls = src.match(/getButtonStyleContract\(/g) ?? [];
    expect(calls).toHaveLength(1);
  });

  test('explore room cover fills its wrap instead of rendering at intrinsic size', () => {
    // StyleSheet.absoluteFill on Image renders at the asset's intrinsic
    // 800x500 on Web, so only the dark top-left slice showed. Explicit
    // 100% sizing fills the wrap on Web and native alike.
    const src = readSrc('app/(tabs)/explore.tsx');
    const cover = src.match(/ROOM_OVERVIEW_COVER[\s\S]*?\/>/);
    expect(cover).not.toBeNull();
    expect(cover?.[0]).not.toContain('absoluteFill');
    expect(src).toMatch(/roomCover: \{[^}]*width: '100%'[^}]*height: '100%'/);
    // Room loading layer shows the full panorama cover (contain, never
    // cropped) over a blurred fill of the same image, instead of an
    // atmosphere close-up cropped by the portrait screen.
    const room = readSrc('app/room.tsx');
    expect(room).not.toContain('ROOM_BACKDROP_SOURCES');
    expect(room).toMatch(/ROOM_OVERVIEW_COVER[\s\S]*?blurRadius/);
    expect(room).toMatch(/panorama: \{[^}]*width: '100%'[^}]*aspectRatio: 16 \/ 9/);
    expect(room).toContain('resizeMode="contain"');
  });

  test('card-preview demo banner spans full width like the edit page', () => {
    const src = readSrc('app/emotion/card-preview.tsx');
    // Inside headerCenter (alignItems center) the banner shrink-wraps;
    // it must sit below the header row as a full-width sibling.
    const bannerAt = src.indexOf('<LocalDemoBanner');
    const spacerAt = src.indexOf('styles.headerSpacer');
    expect(bannerAt).toBeGreaterThan(spacerAt);
  });
});
