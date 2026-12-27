import type { ReactNode } from 'react';
import { memo, useId, useRef, type ComponentRef } from 'react';
import { Image, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurTargetView } from 'expo-blur';
import { StatusBar } from 'expo-status-bar';
import Svg, { Defs, Ellipse, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SurfaceBlurContext } from './SurfaceBlurContext';
import { useThemeMode, useThemeTokens, type ThemeMode } from '../theme';

const AMBIENT_ORB = require('../../assets/home/amber-glow-soft.png');

export interface ScreenProps {
  mode?: ThemeMode;
  variant?: 'default' | 'chat';
  safeAreaTop?: boolean;
  safeAreaBottom?: boolean;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}

// Limit the warm light to the top right. A full-screen diagonal wash turns
// the reading surface yellow on narrow phones, especially on the web.
export const PearlBackdrop = memo(function PearlBackdrop({ chat = false }: { chat?: boolean }) {
  const id = 'canvas' + useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <Svg width="100%" height="100%" viewBox="0 0 390 867" preserveAspectRatio="none">
      <Defs>
        <RadialGradient id={id + 'sun'} gradientUnits="userSpaceOnUse" cx="404" cy="80" r="235">
          <Stop offset="0" stopColor="#FFFBD9" />
          <Stop offset="0.42" stopColor="#FFEBCB" stopOpacity={chat ? 0.48 : 0.58} />
          <Stop offset="1" stopColor="#FFE8D8" stopOpacity="0" />
        </RadialGradient>
        <RadialGradient id={id + 'rose'} gradientUnits="userSpaceOnUse" cx="-30" cy="830" r="365">
          <Stop offset="0" stopColor="#FBDDD8" stopOpacity={chat ? 0.34 : 0.71} />
          <Stop offset="1" stopColor="#FBDDD8" stopOpacity="0" />
        </RadialGradient>
        <RadialGradient id={id + 'glint'} cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor="#FFFFF2" stopOpacity="0.77" />
          <Stop offset="1" stopColor="#FFFFF2" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Rect width="390" height="867" fill={chat ? '#FCF5F0' : '#FBF4EF'} />
      <Rect width="390" height="320" fill={`url(#${id}sun)`} />
      <Ellipse cx="375" cy="52" rx="126" ry="29" transform="rotate(-40 375 52)" fill={`url(#${id}glint)`} />
      <Rect y="460" width="390" height="407" fill={`url(#${id}rose)`} />
    </Svg>
  );
});

/**
 * Full-bleed ambient backdrop. Light mode uses broad, continuous gradients;
 * dark mode retains the existing three restrained warm light pools.
 */
export function Screen({
  mode: modeOverride,
  variant = 'default',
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
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, Platform.OS === 'web' && mode === 'dark' && styles.clipOrbs]}
    >
      {mode === 'dark' ? (
        <>
          <LinearGradient
            colors={tokens.bgGradient}
            start={{ x: 0, y: 0 }}
            end={{ x: 0.2, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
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
        <PearlBackdrop chat={variant === 'chat'} />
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
  // Off-screen light pools must not make the Web phone frame scroll on login.
  clipOrbs: { overflow: 'hidden' },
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
