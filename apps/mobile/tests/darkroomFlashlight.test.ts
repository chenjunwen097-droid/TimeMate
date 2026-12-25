import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from '@jest/globals';
import {
  FLASHLIGHT_CORE_RATIO,
  FLASHLIGHT_FEATHER_RATIO,
  FLASHLIGHT_RADIUS,
  clampFlashlightCenter,
  filmNegativeBox,
  flashlightAlphaAt,
  flashlightHaloColors,
  flashlightLayers,
} from '../src/room/darkroomFlashlight';

/**
 * Darkroom T2 (#21): flashlight aperture preview of the negative.
 * Press-drag lights a large aperture (prototype radius 240): positive
 * inside, negative outside, feathered warm edge, release extinguishes.
 */
const readApp = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8');

describe('flashlight aperture geometry', () => {
  test('large aperture: radius 240, solid core to 58%, feather to 78%', () => {
    expect(FLASHLIGHT_RADIUS).toBe(240);
    expect(FLASHLIGHT_CORE_RATIO).toBeCloseTo(0.58);
    expect(FLASHLIGHT_FEATHER_RATIO).toBeCloseTo(0.78);
  });

  test('alpha is full positive in the core, zero outside, smooth between', () => {
    const core = FLASHLIGHT_RADIUS * FLASHLIGHT_CORE_RATIO;
    const feather = FLASHLIGHT_RADIUS * FLASHLIGHT_FEATHER_RATIO;
    expect(flashlightAlphaAt(0)).toBe(1);
    expect(flashlightAlphaAt(core)).toBe(1);
    expect(flashlightAlphaAt(feather)).toBe(0);
    expect(flashlightAlphaAt(FLASHLIGHT_RADIUS)).toBe(0);
    const mid = flashlightAlphaAt((core + feather) / 2);
    expect(mid).toBeGreaterThan(0.3);
    expect(mid).toBeLessThan(0.7);
    // Monotonic falloff: no hard edge anywhere in the feather band.
    let prev = 1;
    for (let d = core; d <= feather; d += 4) {
      const a = flashlightAlphaAt(d);
      expect(a).toBeLessThanOrEqual(prev);
      expect(prev - a).toBeLessThan(0.25);
      prev = a;
    }
  });

  test('clip layers stack from feather edge to an opaque core', () => {
    const layers = flashlightLayers();
    expect(layers.length).toBeGreaterThanOrEqual(12);
    expect(layers.length).toBeLessThanOrEqual(16);
    const radii = layers.map((l) => l.radius);
    // Outermost first, strictly shrinking toward the core. The
    // outermost layer sits inside the feather edge: a layer exactly
    // on it would have opacity 0 and render nothing.
    for (let i = 1; i < radii.length; i += 1) {
      expect(radii[i]).toBeLessThan(radii[i - 1]);
    }
    expect(radii[0]).toBeLessThan(FLASHLIGHT_RADIUS * FLASHLIGHT_FEATHER_RATIO);
    expect(radii[radii.length - 1]).toBeCloseTo(
      FLASHLIGHT_RADIUS * FLASHLIGHT_CORE_RATIO,
    );
    // Stacked alpha at each radius tracks the smooth falloff curve,
    // with no visible ring: crossing any layer boundary (including
    // from the bare negative outside) steps alpha by less than 0.1.
    let remaining = 1;
    let prevStacked = 0;
    for (const layer of layers) {
      expect(layer.opacity).toBeGreaterThan(0);
      remaining *= 1 - layer.opacity;
      const stacked = 1 - remaining;
      expect(Math.abs(stacked - flashlightAlphaAt(layer.radius))).toBeLessThan(0.16);
      expect(stacked - prevStacked).toBeLessThan(0.1);
      prevStacked = stacked;
    }
    expect(prevStacked).toBeCloseTo(1);
    expect(layers[layers.length - 1].opacity).toBe(1);
  });

  test('negative crop matches positive cover crop for any photo shape', () => {
    // Centered cover/slice crop of an image into a box, as fractions
    // of the image: the visible source rect.
    const coverRect = (iw: number, ih: number, bw: number, bh: number) => {
      const scale = Math.max(bw / iw, bh / ih);
      const w = bw / scale / iw;
      const h = bh / scale / ih;
      return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
    };
    const frames: Array<[number, number]> = [
      [320, 280],
      [360, 280],
      [280, 280],
    ];
    const photos: Array<[number, number]> = [
      [900, 1600], // portrait
      [1200, 1200], // square
      [1600, 900], // landscape
    ];
    for (const [fw, fh] of frames) {
      const box = filmNegativeBox(fw, fh);
      // The negative box carries the frame's own aspect, so the SVG
      // slice into the frame crops nothing further.
      expect(box.width / box.height).toBeCloseTo(fw / fh, 6);
      expect(box.viewBox).toBe(`0 0 ${box.width} ${box.height}`);
      for (const [iw, ih] of photos) {
        // Negative: image slice-cropped into the box, then the box
        // slice-cropped into the frame (identity at equal aspect).
        const neg = coverRect(iw, ih, box.width, box.height);
        const slice = coverRect(box.width, box.height, fw, fh);
        const negVisible = {
          x: neg.x + slice.x * neg.w,
          y: neg.y + slice.y * neg.h,
          w: slice.w * neg.w,
          h: slice.h * neg.h,
        };
        // Positive: image cover-cropped straight into the frame.
        const pos = coverRect(iw, ih, fw, fh);
        expect(negVisible.x).toBeCloseTo(pos.x, 6);
        expect(negVisible.y).toBeCloseTo(pos.y, 6);
        expect(negVisible.w).toBeCloseTo(pos.w, 6);
        expect(negVisible.h).toBeCloseTo(pos.h, 6);
      }
    }
    // Before first layout the box is still a sane positive size.
    const fallback = filmNegativeBox(0, 0);
    expect(fallback.width).toBeGreaterThan(0);
    expect(fallback.height).toBeGreaterThan(0);
  });

  test('aperture center clamps inside the frame', () => {
    expect(clampFlashlightCenter(-20, 999, 320, 300)).toEqual({ x: 0, y: 300 });
    expect(clampFlashlightCenter(160, 150, 320, 300)).toEqual({ x: 160, y: 150 });
    expect(clampFlashlightCenter(999, -5, 320, 300)).toEqual({ x: 320, y: 0 });
  });
});

describe('flashlight halo reads in both themes', () => {
  test('dark and light halo palettes are warm and distinct', () => {
    const dark = flashlightHaloColors('dark');
    const light = flashlightHaloColors('light');
    for (const palette of [dark, light]) {
      expect(palette).toHaveLength(3);
      expect(palette[0].color).toContain('255,');
      expect(palette[0].opacity).toBeGreaterThan(0);
      expect(palette[2].opacity).toBe(0);
    }
    expect(dark).not.toEqual(light);
  });
});

describe('darkroom sheet wires the flashlight preview step', () => {
  const sheet = () => readApp('src/components/DarkroomPrintSheet.tsx');

  test('press-drag aperture replaces the lift-to-warm-lamp stage', () => {
    const src = sheet();
    expect(src).toContain('按住拖动，照亮看看');
    expect(src).toContain('松手就会熄灭');
    expect(src).not.toContain('举到暖灯下');
    expect(src).not.toContain('向上拖起底片');
    expect(src).not.toContain('darkroomReveal');
  });

  test('preview is skippable and restorable, print path untouched', () => {
    const src = sheet();
    expect(src).toContain('跳过预览');
    expect(src).toContain('再看一次负片');
    // Upload / on-wall chain stays exactly as before.
    expect(src).toContain('冲印上墙');
    expect(src).toContain('onSubmit({');
  });

  test('negative rendering still uses the on-device film matrix', () => {
    const src = sheet();
    expect(src).toContain('FILM_NEGATIVE_MATRIX');
    expect(src).toContain('flashlightLayers');
    // Negative box follows the measured frame aspect, not a fixed
    // 4:3 viewBox that double-crops against the positive cover.
    expect(src).toContain('filmNegativeBox');
    expect(src).not.toContain('0 0 100 75');
  });

  test('long-press activates the light so sheet scrolling wins a quick drag', () => {
    const src = sheet();
    expect(src).toContain('activateAfterLongPress(180)');
    expect(src).not.toContain('.minDistance(0)');
    // Lighting happens on activation (after the hold), extinguishing
    // once on finalize; no duplicate onEnd extinguish.
    expect(src).toContain('.onStart(');
    expect(src).toContain('.onFinalize(');
    expect(src).not.toContain('.onEnd(');
  });

  test('lighting gives one light haptic tick and aperture scale is clamped', () => {
    const src = sheet();
    expect(src).toContain('Vibration.vibrate');
    expect(src).toContain('Extrapolation.CLAMP');
  });

  test('preview image failure is shown, not a silent blank frame', () => {
    const src = sheet();
    expect(src).toContain('previewImageFailed');
    expect(src).toContain('照片暂时读不到');
  });
});
