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

test('dark glass catches light at the edges without a second ambient light source', () => {
  const glass = getSurfaceStyleContract('L2', 'dark');
  expect(glass.borderRadius).toBe(24);
  expect(glass.blurIntensity).toBe(20);
  expect(glass.backgroundGradient).toContain('rgba(96,64,55,0.58)');
  expect(glass.contentStyle.backgroundColor).toBeUndefined();
  expect(glass.glowAlpha).toBe(0);
  expect(getSurfaceStyleContract('L3', 'dark').blurIntensity).toBe(24);
  const reduced = getSurfaceStyleContract('L2', 'dark', { blurFallback: true });
  expect(reduced.blurIntensity).toBe(0);
  expect(reduced.contentStyle.backgroundColor).toBe('#50342D');
  expect(reduced.backgroundGradient).not.toBeNull();
  expect(reduced.borderGradient).toEqual(glass.borderGradient);
});
