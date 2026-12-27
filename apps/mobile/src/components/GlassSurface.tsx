import { useContext, type ReactNode } from 'react';
import { Image, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { useThemeMode, type ThemeMode } from '../theme';
import { PEARL_GLOW_TOKENS } from '../theme/tokens';
import { getSurfaceStyleContract, type SurfaceLevel } from './surfaceStyles';
import { SurfaceBlurContext } from './SurfaceBlurContext';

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
  const showHighlight = glassHighlight ?? mode === 'light';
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

  const innerBody = (
    <View style={[contract.contentStyle, contentStyle]}>
      {contract.blurIntensity > 0 && !opaque && (Platform.OS !== 'android' || blurTarget) ? (
        <BlurView
          intensity={contract.blurIntensity}
          tint="light"
          blurTarget={Platform.OS === 'android' ? blurTarget ?? undefined : undefined}
          blurMethod={Platform.OS === 'android' ? 'dimezisBlurViewSdk31Plus' : undefined}
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      {contract.backgroundGradient ? (
        <LinearGradient
          colors={contract.backgroundGradient}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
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
      {contract.borderGradient ? (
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
      {showHighlight && mode === 'light' && !opaque ? (
        <>
          <LinearGradient
            colors={PEARL_GLOW_TOKENS.glassRefraction.top}
            locations={[0, 0.48, 1]}
            start={{ x: 0, y: 0 }}
            end={{ x: 0, y: 1 }}
            style={styles.refractionTop}
            pointerEvents="none"
          />
          <LinearGradient
            colors={PEARL_GLOW_TOKENS.glassRefraction.left}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.refractionLeft}
            pointerEvents="none"
          />
          <LinearGradient
            colors={PEARL_GLOW_TOKENS.glassRefraction.bottom}
            start={{ x: 0, y: 0 }}
            end={{ x: 0, y: 1 }}
            style={styles.refractionBottom}
            pointerEvents="none"
          />
        </>
      ) : null}
      {mode === 'light' && !opaque ? (
        <View
          pointerEvents="none"
          style={[
            styles.innerRim,
            { borderRadius: Math.max(0, contract.borderRadius - 2) },
          ]}
        />
      ) : null}
      {children}
    </View>
  );

  if (!contract.borderGradient) {
    return <View style={[contract.outerStyle, style]}>{innerBody}</View>;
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
  innerRim: {
    position: 'absolute',
    top: 1,
    left: 1,
    right: 1,
    bottom: 1,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.85)',
  },
  rimHighlight: {
    position: 'absolute',
    top: 0,
    left: 18,
    right: 18,
    height: StyleSheet.hairlineWidth,
    opacity: 0.35,
  },
  refractionTop: {
    position: 'absolute',
    top: 1,
    left: 12,
    right: 12,
    height: 12,
  },
  refractionLeft: {
    position: 'absolute',
    top: 12,
    bottom: 12,
    left: 0,
    width: 10,
  },
  refractionBottom: {
    position: 'absolute',
    bottom: 1,
    left: 16,
    right: 16,
    height: 7,
  },
});
