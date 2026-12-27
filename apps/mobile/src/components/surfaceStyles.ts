import { warmGlass } from '../theme/warmGlass';
import type { ViewStyle } from 'react-native';
import { PEARL_GLOW_TOKENS, THEME_TOKENS, type ThemeMode } from '../theme/tokens';

export type SurfaceLevel = 'L1' | 'L2' | 'L3';

export interface SurfaceStyleOptions {
  borderRadius?: number;
  hasExplicitHeight?: boolean;
  opaque?: boolean;
  blurFallback?: boolean;
  backgroundGradientOverride?: readonly [string, string, ...string[]];
}

export interface SurfaceStyleContract {
  level: SurfaceLevel;
  hasShadow: boolean;
  borderWidth: number;
  borderRadius: number;
  borderGradient: readonly [string, string, ...string[]] | null;
  backgroundGradient: readonly [string, string, ...string[]] | null;
  glowAlpha: number;
  glowColor: string;
  rimHighlight: string;
  innerShade: readonly [string, string];
  ambientGlowAlpha: number;
  blurIntensity: number;
  outerStyle: ViewStyle;
  contentStyle: ViewStyle;
}

/**
 * Pure style contract for Surface L1 / L2 / L3 (`spec.md` §1.3 & §6):
 * - Outer shadow `View` NEVER sets `overflow: 'hidden'` (prevents clipped iOS shadows).
 * - Inner content wrapper NEVER sets `flex: 1` unless `hasExplicitHeight` is true
 *   (prevents 2px collapse under Yoga).
 */
export function getSurfaceStyleContract(
  level: SurfaceLevel,
  mode: ThemeMode,
  options: SurfaceStyleOptions = {},
): SurfaceStyleContract {
  const tokens = THEME_TOKENS[mode];
  const borderRadius = options.borderRadius ?? (level === 'L3' ? 28 : level === 'L2' ? 24 : 16);
  const hasExplicitHeight = options.hasExplicitHeight ?? false;
  const opaque = options.opaque ?? false;
  const blurFallback = options.blurFallback ?? false;
  const backgroundGradientOverride = options.backgroundGradientOverride;
  const rimHighlight = tokens.cardRimHighlight;
  const innerShade = tokens.cardInnerShade;
  const ambientGlowAlpha = tokens.cardAmbientGlowAlpha;

  if (level === 'L1') {
    return {
      level,
      hasShadow: false,
      borderWidth: 1,
      borderRadius,
      borderGradient: null,
      backgroundGradient: opaque
        ? null
        : backgroundGradientOverride ??
          (mode === 'dark' ? warmGlass.reading : !blurFallback
            ? (['rgba(255,252,246,0.72)', 'rgba(255,252,246,0.62)', 'rgba(242,216,209,0.30)'] as const)
            : null),
      glowAlpha: 0,
      glowColor: tokens.glowWarmColor,
      rimHighlight,
      innerShade,
      ambientGlowAlpha: 0,
      blurIntensity: !opaque && !blurFallback ? 8 : 0,
      outerStyle: {
        borderRadius,
      },
      contentStyle: {
        ...(hasExplicitHeight ? { flex: 1 } : {}),
        borderRadius,
        borderWidth: 1,
        borderColor: tokens.l1Border,
        backgroundColor: opaque
          ? tokens.overlayOpaqueBg
          : backgroundGradientOverride || (mode === 'light' && !blurFallback)
            ? undefined
            : blurFallback && mode === 'light'
              ? PEARL_GLOW_TOKENS.blurFallback
              : tokens.surfaceL1Bg,
        overflow: 'hidden',
      },
    };
  }

  const isL3 = level === 'L3';
  const glowAlpha = opaque ? 0 : isL3 ? tokens.surfaceL3GlowAlpha : tokens.surfaceL2GlowAlpha;
  const borderGradient = isL3 ? tokens.l3BorderGradient : tokens.l2BorderGradient;
  const backgroundGradient = opaque
    ? null
    : backgroundGradientOverride ??
      (mode === 'dark'
        ? isL3 ? warmGlass.strong : warmGlass.glass
        : blurFallback ? null
        : isL3 ? tokens.l3Gradient
        : (['rgba(255,252,246,0.66)', 'rgba(255,252,246,0.58)', 'rgba(242,216,209,0.34)'] as const));
  const fallbackFill = backgroundGradient === warmGlass.rose ? '#603D34'
    : backgroundGradient === warmGlass.honey ? '#60452F' : '#50342D';
  const blur = backgroundGradient === warmGlass.reading ? 8
    : backgroundGradient === warmGlass.rose ? 22
    : isL3 ? 24 : 20;
  const borderWidth = 1;
  const innerRadius = Math.max(0, borderRadius - borderWidth);

  return {
    level,
    hasShadow: true,
    borderWidth,
    borderRadius,
    borderGradient,
    backgroundGradient,
    glowAlpha,
    glowColor: tokens.glowWarmColor,
    rimHighlight,
    innerShade,
    ambientGlowAlpha: opaque ? 0 : ambientGlowAlpha,
    blurIntensity: !opaque && !blurFallback ? blur : 0,
    outerStyle: {
      borderRadius,
      shadowColor: tokens.shadowColor,
      shadowOffset: {
        width: 0,
        height: isL3 ? 8 : 6,
      },
      shadowOpacity: mode === 'dark' ? (isL3 ? 0.36 : 0.30) : isL3 ? 0.14 : 0.12,
      shadowRadius: isL3 ? 24 : 18,
      elevation: mode === 'light' ? (isL3 ? 3 : 2) : isL3 ? 8 : 5,
    },
    contentStyle: {
      ...(hasExplicitHeight ? { flex: 1 } : {}),
      borderRadius: innerRadius,
      backgroundColor: opaque
        ? tokens.overlayOpaqueBg
        : blurFallback && mode === 'dark'
          ? fallbackFill
          : backgroundGradient ? undefined : PEARL_GLOW_TOKENS.blurFallback,
      overflow: 'hidden',
    },
  };
}
