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
  const borderRadius =
    options.borderRadius ??
    (mode === 'light'
      ? level === 'L3'
        ? 28
        : level === 'L2'
          ? 24
          : 16
      : level === 'L3'
        ? 32
        : level === 'L2'
          ? 28
          : 20);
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
          (mode === 'light' && !blurFallback
            ? (['rgba(255,252,246,0.72)', 'rgba(255,252,246,0.62)', 'rgba(242,216,209,0.30)'] as const)
            : null),
      glowAlpha: 0,
      glowColor: tokens.glowWarmColor,
      rimHighlight,
      innerShade,
      ambientGlowAlpha: 0,
      blurIntensity: mode === 'light' && !blurFallback ? 8 : 0,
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
      (!blurFallback && isL3
        ? tokens.l3Gradient
        : !blurFallback && mode === 'light'
          ? (['rgba(255,252,246,0.66)', 'rgba(255,252,246,0.58)', 'rgba(242,216,209,0.34)'] as const)
          : null);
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
      blurIntensity: mode === 'light' && !opaque && !blurFallback ? (isL3 ? 24 : 20) : 0,
    outerStyle: {
      borderRadius,
      shadowColor: tokens.shadowColor,
      shadowOffset: {
        width: 0,
        height: mode === 'dark' ? (isL3 ? 12 : 8) : isL3 ? 8 : 6,
      },
      shadowOpacity: mode === 'dark' ? (isL3 ? 0.36 : 0.28) : isL3 ? 0.14 : 0.12,
      shadowRadius: isL3 ? 24 : mode === 'dark' ? 16 : 18,
      elevation: mode === 'light' ? (isL3 ? 3 : 2) : isL3 ? 8 : 5,
    },
    contentStyle: {
      ...(hasExplicitHeight ? { flex: 1 } : {}),
      borderRadius: innerRadius,
      backgroundColor: opaque
        ? tokens.overlayOpaqueBg
        : backgroundGradientOverride
          ? undefined
          : blurFallback && mode === 'light'
            ? PEARL_GLOW_TOKENS.blurFallback
            : isL3 || (mode === 'light' && !blurFallback)
              ? undefined
              : tokens.l2Bg,
      overflow: 'hidden',
    },
  };
}
