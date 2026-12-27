import { useContext, type ReactNode } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { useThemeMode, type ThemeMode } from '../theme';
import { getSurfaceStyleContract, type SurfaceLevel } from './surfaceStyles';
import { SurfaceBlurContext } from './SurfaceBlurContext';
import { warmGlass } from '../theme/warmGlass';
import { GlassLight } from './AmberReflections';
import { PearlReflections } from './PearlReflections';

// Android 10+ supports inset shadows. Keep the same thin rim and the
// existing platform shadow on older devices.
const supportsInset = Platform.OS !== 'android' || Number(Platform.Version) >= 29;

export interface GlassSurfaceProps {
  level?: SurfaceLevel;
  mode?: ThemeMode;
  borderRadius?: number;
  hasExplicitHeight?: boolean;
  opaque?: boolean;
  fillGradient?: readonly [string, string, ...string[]];
  glassHighlight?: boolean;
  /** A02 hues belong to the selected mood, including the fine outer edge. */
  rimColor?: string;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  children?: ReactNode;
}

/**
 * Tiered frosted-glass container implementing Surface L1 / L2 / L3 (`spec.md` §1.3 & §6).
 */
export function GlassSurface({
  level = 'L2',
  mode: modeOverride,
  borderRadius,
  hasExplicitHeight = false,
  opaque = false,
  fillGradient,
  glassHighlight,
  rimColor,
  style,
  contentStyle,
  children,
}: GlassSurfaceProps) {
  const mode = useThemeMode(modeOverride);
  const pearl = mode === 'light' && !opaque;
  const warm = mode === 'dark' && !opaque;
  const showHighlight = !opaque && (glassHighlight ?? true);
  const blurTarget = useContext(SurfaceBlurContext);
  const androidFallback =
    Platform.OS === 'android' &&
    (!blurTarget || Number(Platform.Version) < 31);
  const contract = getSurfaceStyleContract(level, mode, {
    borderRadius,
    hasExplicitHeight,
    opaque,
    blurFallback: androidFallback,
    backgroundGradientOverride: fillGradient,
  });
  // A Web backdrop filter inside a scrolling sheet can otherwise paint outside the rounded edge.
  const backdrop = [StyleSheet.absoluteFill, { borderRadius: contract.contentStyle.borderRadius }];

  const innerBody = (
    <View style={[contract.contentStyle, contentStyle]}>
      {contract.blurIntensity > 0 && !opaque && (Platform.OS !== 'android' || blurTarget) ? (
        <BlurView
          intensity={contract.blurIntensity}
          tint={mode}
          blurTarget={Platform.OS === 'android' ? blurTarget ?? undefined : undefined}
          blurMethod={Platform.OS === 'android' ? 'dimezisBlurViewSdk31Plus' : undefined}
          pointerEvents="none"
          style={backdrop}
        />
      ) : null}
      {contract.backgroundGradient ? (
        <LinearGradient
          colors={contract.backgroundGradient}
          start={{ x: 0, y: 0 }}
          end={{ x: warm ? 0.12 : 1, y: pearl && fillGradient ? 0.36 : 1 }}
          style={backdrop}
          pointerEvents="none"
        />
      ) : null}
      {warm && showHighlight && level !== 'L1' && fillGradient !== warmGlass.reading && (
        <GlassLight tint={rimColor} />
      )}
      {showHighlight ? (
        <View
          pointerEvents="none"
          style={[
            styles.innerRim,
            pearl && level !== 'L1' && styles.glassLine,
            warm && {
              borderColor: rimColor ? rimColor + '59' : '#FFD1AD57',
              borderTopColor: rimColor ? rimColor + '88' : '#FFD9BD94',
              borderBottomColor: rimColor ? rimColor + '74' : '#FFD1AD80',
            },
            warm && (level === 'L1' || contract.blurIntensity === 8) && styles.softEdge,
            level !== 'L1' && supportsInset && (warm ? styles.warmRefraction : styles.refraction),
            { borderRadius: Math.max(0, contract.borderRadius - 3) },
          ]}
        />
      ) : null}
      {pearl && showHighlight && level !== 'L1' && <PearlReflections radius={contract.borderRadius} />}
      {children}
    </View>
  );

  if (!contract.borderGradient) {
    return <View style={[contract.outerStyle, style]}>{innerBody}</View>;
  }

  // Paint only the edge, leaving the center clear for blur and the card's
  // own tint. A full warm-grey gradient underneath muddies blue moods.
  if (pearl || warm) {
    return (
      <View style={[contract.outerStyle, supportsInset && (warm ? styles.warmShadow : styles.pearlShadow), style]}>
        <View
          style={[
            hasExplicitHeight && styles.flexFill,
            pearl ? styles.edge : { borderColor: rimColor ? rimColor + 'B8' : '#E9AE8899',
              borderTopColor: rimColor ? rimColor + 'D0' : '#FFD7B7C9',
              borderBottomColor: rimColor ? rimColor + 'C2' : '#F8BD91B3' },
            { borderRadius: contract.borderRadius, borderWidth: contract.borderWidth },
          ]}
        >
          {innerBody}
        </View>
        {warm && showHighlight && (
          <PearlReflections radius={contract.borderRadius} mode="dark"
            kind={fillGradient === warmGlass.reading ? 'reading' : 'card'} tint={rimColor} />
        )}
      </View>
    );
  }

  return (
    <View style={[contract.outerStyle, style]}>
      <LinearGradient
        colors={contract.borderGradient}
        locations={[0, 0.38, 1]}
        start={{ x: 0, y: 0 }}
        end={mode === 'light' ? { x: 0, y: 1 } : { x: 1, y: 1 }}
        style={[
          hasExplicitHeight ? styles.flexFill : undefined,
          {
            borderRadius: contract.borderRadius,
            padding: contract.borderWidth,
          },
        ]}
      >
        {innerBody}
      </LinearGradient>
    </View>
  );
}

export const Surface = GlassSurface;

const styles = StyleSheet.create({
  flexFill: {
    flex: 1,
  },
  warmShadow: {
    shadowOpacity: 0,
    elevation: 0,
    boxShadow: '0 6px 18px rgba(18,9,7,0.30), 0 2px 5px rgba(18,9,7,0.18)',
  },
  softEdge: { borderColor: 'rgba(255,209,173,0.14)' },
  warmRefraction: {
    boxShadow: 'inset 0px 2px 6px rgba(255,215,167,0.30), inset 0px -2px 7px rgba(243,169,98,0.25)',
  },
  pearlShadow: {
    shadowOpacity: 0,
    elevation: 0,
    boxShadow: '0 8px 15px rgba(165,91,47,0.13), 0 4px 6px rgba(189,116,63,0.11)',
  },
  edge: {
    borderColor: 'rgba(255,255,255,0.91)',
    borderBottomColor: '#FFFFFF',
  },
  innerRim: {
    ...StyleSheet.absoluteFill,
    margin: 1.5,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.62)',
    borderTopColor: 'rgba(255,255,255,0.96)',
    borderBottomColor: 'rgba(255,255,255,0.94)',
  },
  glassLine: {
    margin: 2,
    borderColor: 'rgba(255,255,255,0.35)',
    borderTopColor: 'rgba(255,255,255,0.56)',
    borderBottomColor: 'rgba(255,255,255,0.52)',
  },
  refraction: {
    boxShadow: 'inset 1px 2px 5px rgba(255,255,255,0.64), inset -1px -2px 5px rgba(255,255,255,0.52)',
  },
  rimHighlight: {
    position: 'absolute',
    top: 0,
    left: 18,
    right: 18,
    height: StyleSheet.hairlineWidth,
    opacity: 0.35,
  },
});
