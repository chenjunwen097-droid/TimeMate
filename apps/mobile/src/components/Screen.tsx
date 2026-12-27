import type { ReactNode } from 'react';
import { useRef, type ComponentRef } from 'react';
import { Image, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurTargetView } from 'expo-blur';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SurfaceBlurContext } from './SurfaceBlurContext';
import { useThemeMode, useThemeTokens, type ThemeMode } from '../theme';

const AMBIENT_ORB = require('../../assets/home/amber-glow-soft.png');

export interface ScreenProps {
  mode?: ThemeMode;
  safeAreaTop?: boolean;
  safeAreaBottom?: boolean;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}

/**
 * Full-bleed ambient backdrop. Light mode uses broad, continuous gradients;
 * dark mode retains the existing three restrained warm light pools.
 */
export function Screen({
  mode: modeOverride,
  safeAreaTop = true,
  safeAreaBottom = false,
  style,
  children,
}: ScreenProps) {
  const mode = useThemeMode(modeOverride);
  const tokens = useThemeTokens(mode);
  const insets = useSafeAreaInsets();
  const blurTargetRef = useRef<ComponentRef<typeof View>>(null);
  const [topRightOrbColor, midOrbColor, bottomOrbColor] = tokens.orbs;
  const orbOpacity = tokens.orbOpacity;
  const backdrop = (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <LinearGradient
        colors={tokens.bgGradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 0.2, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {mode === 'dark' ? (
        <>
          <Image
            source={AMBIENT_ORB}
            tintColor={topRightOrbColor}
            resizeMode="stretch"
            style={[styles.orbTopRight, { opacity: orbOpacity[0] }]}
          />
          <Image
            source={AMBIENT_ORB}
            tintColor={midOrbColor}
            resizeMode="stretch"
            style={[styles.orbMidRight, { opacity: orbOpacity[1] }]}
          />
          <Image
            source={AMBIENT_ORB}
            tintColor={bottomOrbColor}
            resizeMode="stretch"
            style={[styles.orbBottom, { opacity: orbOpacity[2] }]}
          />
          <LinearGradient
            colors={tokens.bgVignette}
            start={{ x: 0, y: 0.3 }}
            end={{ x: 0, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
        </>
      ) : (
        <>
          <LinearGradient
            colors={[topRightOrbColor, 'rgba(254,248,223,0.38)', 'rgba(254,248,223,0)']}
            locations={[0, 0.38, 1]}
            start={{ x: 1, y: 0 }}
            end={{ x: 0.08, y: 0.62 }}
            style={StyleSheet.absoluteFill}
          />
          <LinearGradient
            colors={['rgba(242,216,209,0.42)', 'rgba(242,216,209,0.18)', 'rgba(242,216,209,0)']}
            locations={[0, 0.45, 1]}
            start={{ x: 0.06, y: 1 }}
            end={{ x: 0.9, y: 0.35 }}
            style={StyleSheet.absoluteFill}
          />
        </>
      )}
    </View>
  );

  return (
    <SurfaceBlurContext.Provider value={Platform.OS === 'android' ? blurTargetRef : null}>
      <View style={[styles.root, style]}>
        <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
        {Platform.OS === 'android' ? (
          <BlurTargetView
            ref={blurTargetRef}
            pointerEvents="none"
            style={StyleSheet.absoluteFill}
          >
            {backdrop}
          </BlurTargetView>
        ) : backdrop}
        <View
          style={[
            styles.content,
            {
              paddingTop: safeAreaTop ? insets.top : 0,
              paddingBottom: safeAreaBottom ? insets.bottom : 0,
            },
          ]}
        >
          {children}
        </View>
      </View>
    </SurfaceBlurContext.Provider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    flex: 1,
  },
  orbTopRight: {
    position: 'absolute',
    top: -260,
    right: -240,
    width: 640,
    height: 640,
  },
  orbMidRight: {
    position: 'absolute',
    top: '30%',
    right: -300,
    width: 560,
    height: 560,
  },
  orbBottom: {
    position: 'absolute',
    bottom: -330,
    left: '4%',
    width: 660,
    height: 660,
  },
  orbBottomRight: {
    position: 'absolute',
    bottom: -320,
    right: -260,
    width: 640,
    height: 640,
  },
});
