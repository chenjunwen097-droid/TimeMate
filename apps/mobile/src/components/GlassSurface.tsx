import { useContext, type ReactNode } from 'react';
import { Image, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { useThemeMode, type ThemeMode } from '../theme';
import { getSurfaceStyleContract, type SurfaceLevel } from './surfaceStyles';
import { SurfaceBlurContext } from './SurfaceBlurContext';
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
  style,
  contentStyle,
  children,
}: GlassSurfaceProps) {
  const mode = useThemeMode(modeOverride);
  const pearl = mode === 'light' && !opaque;
  const showHighlight = pearl && (glassHighlight ?? true);
  const blurTarget = useContext(SurfaceBlurContext);
  const androidFallback =
    mode === 'light' &&
    Platform.OS === 'android' &&
    (!blurTarget || Number(Platform.Version) < 31);
  const contract = getSurfaceStyleContract(level, mode, {
    borderRadius,
    hasExplicitHeight,
    opaque,
    blurFallback: androidFallback,
    backgroundGradientOverride: fillGradient,
  });
  // Backdrop filters inside a scrolling sheet can paint past a clipped parent on Web.
  const backdrop = pearl
    ? [StyleSheet.absoluteFill, { borderRadius: contract.contentStyle.borderRadius }]
    : StyleSheet.absoluteFill;

  const innerBody = (
    <View style={[contract.contentStyle, contentStyle]}>
      {contract.blurIntensity > 0 && !opaque && (Platform.OS !== 'android' || blurTarget) ? (
        <BlurView
          intensity={contract.blurIntensity}
          tint="light"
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
          end={{ x: 1, y: pearl && fillGradient ? 0.36 : 1 }}
          style={backdrop}
          pointerEvents="none"
        />
      ) : null}
      {contract.glowAlpha > 0 ? (
        <Image
          source={require('../../assets/home/amber-glow-soft.png')}
          tintColor={contract.glowColor}
          pointerEvents="none"
          style={[
            styles.topLeftGlow,
            {
              opacity: contract.glowAlpha,
            },
          ]}
          resizeMode="contain"
        />
      ) : null}
      {contract.borderGradient && !pearl ? (
        <>
          <LinearGradient
            colors={contract.innerShade}
            start={{ x: 0, y: 0.55 }}
            end={{ x: 0, y: 1 }}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />
          <View
            pointerEvents="none"
            style={[styles.rimHighlight, { backgroundColor: contract.rimHighlight }]}
          />
        </>
      ) : null}
      {showHighlight ? (
        <View
          pointerEvents="none"
          style={[
            styles.innerRim,
            level !== 'L1' && styles.glassLine,
            level !== 'L1' && supportsInset && styles.refraction,
            { borderRadius: Math.max(0, contract.borderRadius - 3) },
          ]}
        />
      ) : null}
      {showHighlight && level !== 'L1' && <PearlReflections radius={contract.borderRadius} />}
      {children}
    </View>
  );

  if (!contract.borderGradient) {
    return <View style={[contract.outerStyle, style]}>{innerBody}</View>;
  }

  // Paint only the edge, leaving the center clear for blur and the card's
  // own tint. A full warm-grey gradient underneath muddies blue moods.
  if (pearl) {
    return (
      <View style={[contract.outerStyle, supportsInset && styles.pearlShadow, style]}>
        <View
          style={[
            hasExplicitHeight && styles.flexFill,
            styles.edge,
            { borderRadius: contract.borderRadius, borderWidth: contract.borderWidth },
          ]}
        >
          {innerBody}
        </View>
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
  topLeftGlow: {
    position: 'absolute',
    top: -110,
    left: -110,
    width: 280,
    height: 280,
    borderRadius: 140,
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
