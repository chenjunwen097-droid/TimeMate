import { expect, test } from '@jest/globals';
import { getSurfaceStyleContract, type SurfaceLevel } from '../src/components/surfaceStyles';
import { PEARL_GLOW_TOKENS, THEME_TOKENS, type ThemeMode } from '../src/theme/tokens';

const LEVELS: SurfaceLevel[] = ['L1', 'L2', 'L3'];
const MODES: ThemeMode[] = ['dark', 'light'];

test('outer shadow wrapper never sets overflow hidden and content never sets flex 1 without explicit height', () => {
  for (const level of LEVELS) {
    for (const mode of MODES) {
      const implicit = getSurfaceStyleContract(level, mode);
      expect(implicit.outerStyle.overflow).toBeUndefined();
      expect(implicit.contentStyle.flex).toBeUndefined();

      const explicit = getSurfaceStyleContract(level, mode, { hasExplicitHeight: true });
      expect(explicit.outerStyle.overflow).toBeUndefined();
      expect(explicit.contentStyle.flex).toBe(1);
    }
  }
});

test('L1, L2, and L3 contracts enforce spec.md §1.3 visual hierarchy', () => {
  for (const mode of MODES) {
    const tokens = THEME_TOKENS[mode];

    const l1 = getSurfaceStyleContract('L1', mode);
    expect(l1.hasShadow).toBe(false);
    expect(l1.borderWidth).toBe(1);
    expect(l1.borderGradient).toBeNull();
    expect(l1.glowAlpha).toBe(0);

    const l2 = getSurfaceStyleContract('L2', mode);
    expect(l2.hasShadow).toBe(true);
    expect(l2.borderGradient).not.toBeNull();
    expect(l2.glowAlpha).toBe(tokens.surfaceL2GlowAlpha);
    expect(l2.contentStyle.overflow).toBe('hidden');

    const l3 = getSurfaceStyleContract('L3', mode);
    expect(l3.hasShadow).toBe(true);
    expect(l3.backgroundGradient).toEqual(tokens.l3Gradient);
    expect(l3.glowAlpha).toBe(tokens.surfaceL3GlowAlpha);
    expect(l3.contentStyle.overflow).toBe('hidden');
  }
});

test('opaque option uses solid overlayOpaqueBg to prevent ghosting', () => {
  for (const mode of MODES) {
    const tokens = THEME_TOKENS[mode];
    const opaqueL2 = getSurfaceStyleContract('L2', mode, { opaque: true });
    expect(opaqueL2.contentStyle.backgroundColor).toBe(tokens.overlayOpaqueBg);
    expect(opaqueL2.backgroundGradient).toBeNull();
    expect(opaqueL2.glowAlpha).toBe(0);

    const opaqueL3 = getSurfaceStyleContract('L3', mode, { opaque: true });
    expect(opaqueL3.contentStyle.backgroundColor).toBe(tokens.overlayOpaqueBg);
    expect(opaqueL3.backgroundGradient).toBeNull();
    expect(opaqueL3.glowAlpha).toBe(0);
  }
});

/**
 * Pearl Glow uses translucent pearl fills over a real blur when supported,
 * with an explicit readable solid fallback for Android devices without it.
 */
test('light glass surfaces use Pearl Glow fills, blur strengths, and solid fallback', () => {
  const l2 = getSurfaceStyleContract('L2', 'light');
  const l3 = getSurfaceStyleContract('L3', 'light');

  expect(l2.contentStyle.backgroundColor).toBeUndefined();
  expect(l2.backgroundGradient?.[0]).toBe('rgba(255,252,246,0.66)');
  expect(l2.blurIntensity).toBe(20);
  expect(l3.blurIntensity).toBe(24);
  expect(l3.backgroundGradient).toEqual([
    'rgba(255,252,246,0.82)',
    'rgba(255,252,246,0.76)',
    'rgba(242,216,209,0.20)',
  ]);
  expect(l2.borderGradient).toEqual([
    'rgba(255,255,255,0.85)',
    'rgba(231,215,201,0.42)',
    'rgba(231,215,201,0.42)',
  ]);
  expect(l2.glowAlpha).toBe(0);
  expect(l3.glowAlpha).toBe(0);

  const fallback = getSurfaceStyleContract('L2', 'light', { blurFallback: true });
  expect(fallback.blurIntensity).toBe(0);
  expect(fallback.contentStyle.backgroundColor).toBe('#FFFAF4');
});

test('home glass variants can keep translucent fills over blur and on no-blur fallback', () => {
  const heroFill = PEARL_GLOW_TOKENS.homeGlass.hero;
  const hero = getSurfaceStyleContract('L3', 'light', {
    backgroundGradientOverride: heroFill,
  });
  expect(hero.backgroundGradient).toEqual(heroFill);
  expect(hero.contentStyle.backgroundColor).toBeUndefined();
  expect(hero.blurIntensity).toBe(24);

  const fallback = getSurfaceStyleContract('L2', 'light', {
    blurFallback: true,
    backgroundGradientOverride: PEARL_GLOW_TOKENS.homeGlass.doll,
  });
  expect(fallback.blurIntensity).toBe(0);
  expect(fallback.backgroundGradient).toEqual(PEARL_GLOW_TOKENS.homeGlass.doll);
  expect(fallback.contentStyle.backgroundColor).toBeUndefined();
  expect(PEARL_GLOW_TOKENS.homeGlass.emotion.heartbroken).toEqual([
    'rgba(216,234,248,0.84)',
    'rgba(216,234,248,0.76)',
  ]);
});

test('dark surface layer parameters match dark glassmorphism spec', () => {
  const tokens = THEME_TOKENS.dark;
  expect(tokens.l2Bg).toBe('rgba(48,35,23,0.80)');
  expect(tokens.l2BorderGradient).toEqual([
    'rgba(240, 216, 184, 0.65)',
    'rgba(210, 175, 130, 0.18)',
    'rgba(255, 210, 150, 0.08)',
  ]);
  expect(tokens.l3Gradient).toEqual([
    'rgba(69,51,35,0.84)',
    'rgba(40,28,19,0.88)',
    'rgba(94,66,39,0.74)',
  ]);
  expect(tokens.l3BorderGradient).toEqual([
    'rgba(240, 216, 184, 0.65)',
    'rgba(210, 175, 130, 0.18)',
    'rgba(255, 210, 150, 0.08)',
  ]);
  expect(tokens.cardRimHighlight).toBe('rgba(255,236,209,0)');
  expect(tokens.cardInnerShade).toEqual(['rgba(10,6,3,0)', 'rgba(10,6,3,0)']);
  expect(tokens.surfaceL2GlowAlpha).toBe(0.18);
  expect(tokens.surfaceL3GlowAlpha).toBe(0.34);
});
