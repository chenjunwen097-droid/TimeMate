import type { ReactNode } from 'react';
import { memo, useId, useRef, type ComponentRef } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { BlurTargetView } from 'expo-blur';
import { StatusBar } from 'expo-status-bar';
import Svg, { Defs, Ellipse, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SurfaceBlurContext } from './SurfaceBlurContext';
import { useThemeMode, type ThemeMode } from '../theme';

import { WarmLightSide } from './AmberReflections';

export interface ScreenProps {
  mode?: ThemeMode;
  variant?: 'default' | 'chat' | 'mamai';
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

// A single broad light source. The assistant's light follows the avatar.
export const WarmBackdrop = memo(function WarmBackdrop({ variant = 'default' }: Pick<ScreenProps, 'variant'>) {
  const id = 'warm' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const mamai = variant === 'mamai';
  const chat = variant === 'chat';
  // A warm core with a feathered, oblique falloff. Both gradients share a
  // centre so the ambient spill and the highlight read as one light source.
  const x = mamai ? 46 : 379;
  const y = mamai ? 55 : 43;
  const tilt = 'rotate(' + (mamai ? 51 : -43) + ' ' + x + ' ' + y + ')';
  return (
    <Svg width="100%" height="100%" viewBox="0 0 390 844" preserveAspectRatio="none">
      <Defs>
        <LinearGradient id={id + 'base'} x1="0%" y1="0%" x2="24%" y2="100%">
          <Stop offset="0" stopColor={mamai ? '#281412' : '#2C1714'} />
          <Stop offset="0.38" stopColor={mamai ? '#321A16' : '#46251F'} />
          <Stop offset="1" stopColor="#1F100E" />
        </LinearGradient>
        <RadialGradient id={id + 'spill'} cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor="#C17849" stopOpacity={chat ? 0.21 : 0.4} />
          <Stop offset="0.54" stopColor="#AD6743" stopOpacity={chat ? 0.1 : 0.2} />
          <Stop offset="1" stopColor="#9B543A" stopOpacity="0" />
        </RadialGradient>
        <RadialGradient id={id + 'lamp'} cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor={mamai ? '#E99247' : '#F29C5A'} stopOpacity={mamai ? 0.74 : chat ? 0.55 : 0.66} />
          <Stop offset="0.24" stopColor="#D18450" stopOpacity={chat ? 0.36 : 0.52} />
          <Stop offset="0.61" stopColor="#BE7041" stopOpacity={chat ? 0.12 : 0.19} />
          <Stop offset="1" stopColor="#AC5B39" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Rect width="390" height="844" fill={'url(#' + id + 'base)'} />
      <Ellipse cx={x} cy={y} rx={mamai ? 345 : 525} ry={mamai ? 208 : 274}
        transform={tilt} fill={'url(#' + id + 'spill)'} />
      <Ellipse cx={x} cy={y} rx={mamai ? 250 : 268} ry={mamai ? 158 : 149}
        transform={tilt} fill={'url(#' + id + 'lamp)'} />
    </Svg>
  );
});

export function Screen({
  mode: modeOverride,
  variant = 'default',
  safeAreaTop = true,
  safeAreaBottom = false,
  style,
  children,
}: ScreenProps) {
  const mode = useThemeMode(modeOverride);
  const insets = useSafeAreaInsets();
  const blurTargetRef = useRef<ComponentRef<typeof View>>(null);
  const backdrop = (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {mode === 'dark' ? <WarmBackdrop variant={variant} /> : <PearlBackdrop chat={variant !== 'default'} />}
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
          <WarmLightSide.Provider value={variant === 'mamai' ? 'left' : 'right'}>
            {children}
          </WarmLightSide.Provider>
        </View>
      </View>
    </SurfaceBlurContext.Provider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { flex: 1 },
});
