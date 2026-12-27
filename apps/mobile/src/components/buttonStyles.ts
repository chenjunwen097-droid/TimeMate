import type { ViewStyle } from 'react-native';
import { THEME_TOKENS, type ThemeMode } from '../theme/tokens';

export type ButtonVariant = 'primary' | 'secondary' | 'danger';

export interface ButtonStyleOptions {
  pressed?: boolean;
  disabled?: boolean;
  compact?: boolean;
  /** Face height override (e.g. AUDIT-15 detail actions are 48dp). */
  height?: number;
  /**
   * Solid face for buttons floating over content (status-card modal
   * actions): the default glass face lets underlying text ghost through,
   * violating the opaque-overlay redline.
   */
  opaqueFace?: boolean;
}

export interface ButtonStyleContract {
  variant: ButtonVariant;
  /** Three-stop gold gradient for primary; null for glass/danger faces. */
  gradient: readonly [string, string, string] | null;
  /**
   * Top light-catching highlight as a horizontal fade
   * (transparent → ctaHighlight → transparent), old CtaTopHighlight shape.
   * Null when disabled or for non-primary variants.
   */
  highlightGradient: readonly [string, string, string] | null;
  /** Pressable carrier: bloom shadow lives here, never overflow hidden. */
  outerStyle: ViewStyle;
  /** Inner face that clips gradient/highlight. */
  faceStyle: ViewStyle;
  labelColor: string;
  iconColor: string;
  labelFontSize: number;
}

function fadeOut(rgba: string): string {
  return rgba.replace(/,\s*[\d.]+\)$/, ',0)');
}

/**
 * Pure style contract for the shared button system (AUDIT-18 #78), modelled
 * on the old AppChrome Primary/SecondaryButton: primary = three-stop gold
 * gradient + top highlight + bloom shadow on a solid mid-stop carrier;
 * secondary = glass face (surfaceL1Bg) + warm border + glass top edge;
 * danger = danger tokens. Pressed/disabled feedback is unified here so
 * pages no longer hand-write it.
 */
export function getButtonStyleContract(
  variant: ButtonVariant,
  mode: ThemeMode,
  options: ButtonStyleOptions = {},
): ButtonStyleContract {
  const tokens = THEME_TOKENS[mode];
  const pressed = options.pressed ?? false;
  const disabled = options.disabled ?? false;
  const compact = options.compact ?? false;

  const outerStyle: ViewStyle = {
    borderRadius: 999,
    ...(disabled && mode !== 'light'
      ? { opacity: 0.42 }
      : pressed
        ? { opacity: variant === 'primary' ? 0.9 : 0.78, transform: [{ scale: 0.98 }] }
        : {}),
  };
  const faceStyle: ViewStyle = {
    minHeight: options.height ?? (compact ? 40 : mode === 'light' ? (variant === 'secondary' ? 46 : 48) : 50),
    borderRadius: 999,
    paddingHorizontal: compact ? 14 : 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: compact ? 5 : 8,
    overflow: 'hidden',
  };

  if (variant === 'primary') {
    if (disabled && mode === 'light') {
      return {
        variant,
        gradient: null,
        highlightGradient: null,
        outerStyle: { ...outerStyle, shadowOpacity: 0, elevation: 0 },
        faceStyle: {
          ...faceStyle,
          backgroundColor: '#EAE1DA',
          borderWidth: 1,
          borderColor: 'rgba(231,215,201,0.55)',
        },
        labelColor: '#A79A90',
        iconColor: '#A79A90',
        labelFontSize: compact ? 13 : 15,
      };
    }
    return {
      variant,
      gradient: tokens.ctaGradient,
      highlightGradient: disabled
        ? null
        : [fadeOut(tokens.ctaHighlight), tokens.ctaHighlight, fadeOut(tokens.ctaHighlight)],
      outerStyle: {
        ...outerStyle,
        // Solid mid-stop carrier so Android elevation / iOS shadow have a
        // pill silhouette to cast; gradient+highlight clip in the face.
        backgroundColor: tokens.ctaGradient[1],
        shadowColor: mode === 'light' ? '#D29A45' : tokens.ctaBloomColor,
        shadowOffset: { width: 0, height: mode === 'light' ? 4 : 6 },
        shadowOpacity: disabled ? 0 : mode === 'light' ? 0.18 : 0.55,
        shadowRadius: mode === 'light' ? 12 : 14,
        elevation: disabled ? 0 : mode === 'light' ? 3 : 6,
      },
      faceStyle: {
        ...faceStyle,
        borderWidth: 1,
        borderColor: mode === 'light' ? 'rgba(255,255,255,0.86)' : 'rgba(255,246,224,0.34)',
      },
      labelColor: tokens.ctaText,
      iconColor: tokens.ctaText,
      labelFontSize: compact ? 13 : 15,
    };
  }

  if (variant === 'danger') {
    return {
      variant,
      gradient: null,
      highlightGradient: null,
      outerStyle,
      faceStyle: {
        ...faceStyle,
        backgroundColor: tokens.dangerBg,
        borderWidth: 1,
        borderColor: tokens.dangerBorder,
        borderTopColor: tokens.dangerBorder,
      },
      labelColor: tokens.danger,
      iconColor: tokens.danger,
      labelFontSize: compact ? 13 : 15,
    };
  }

  return {
    variant,
    gradient: null,
    highlightGradient: null,
    outerStyle,
    faceStyle: {
      ...faceStyle,
      backgroundColor: options.opaqueFace
        ? mode === 'light'
          ? '#FFFCF8'
          : '#261C13'
        : mode === 'light'
          ? 'rgba(255,252,246,0.80)'
          : tokens.surfaceL1Bg,
      borderWidth: 1,
      borderColor: mode === 'light' ? 'rgba(185,121,48,0.55)' : tokens.l1Border,
      // cardRimHighlight is transparent in dark mode and near-invisible
      // white in light; as borderTopColor it erases the top edge. Keep
      // the visible warm border on all four sides.
      borderTopColor: mode === 'light' ? 'rgba(185,121,48,0.55)' : tokens.l1Border,
    },
    labelColor: mode === 'light' ? '#99510B' : tokens.textPrimary,
    iconColor: tokens.textAccent,
    labelFontSize: compact ? 13 : 15,
  };
}
