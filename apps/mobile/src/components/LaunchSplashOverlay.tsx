import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Reanimated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { colors, fonts, spacing } from '@/theme';

export const MIN_LAUNCH_SPLASH_MS = 1100;
const EXIT_DURATION_MS = 280;
const APP_ICON = require('../../assets/icon.png');
const GLOW_ASSET = require('../../assets/images/splash-warm-glow.png');

export function LaunchSplashOverlay({
  appReady,
  forceVisibleForTests = false,
  onFirstPaint,
}: {
  appReady: boolean;
  forceVisibleForTests?: boolean;
  onFirstPaint?: () => void;
}) {
  const skipInTests = Boolean(process.env.JEST_WORKER_ID) && !forceVisibleForTests;
  const [minDurationElapsed, setMinDurationElapsed] = useState(skipInTests);
  const [dismissed, setDismissed] = useState(skipInTests);
  const paintedRef = useRef(false);

  const iconScale = useSharedValue(1);
  const glowOpacity = useSharedValue(0.58);
  const glowScale = useSharedValue(0.98);
  const overlayOpacity = useSharedValue(1);
  const overlayScale = useSharedValue(1);

  const handleOverlayLayout = useCallback(() => {
    if (paintedRef.current) return;
    paintedRef.current = true;
    onFirstPaint?.();
  }, [onFirstPaint]);

  useEffect(() => {
    if (skipInTests) return undefined;
    // Gentle single warm-lamp swell without abrupt 0->1 fade-in or rapid flicker.
    glowOpacity.value = withTiming(0.84, {
      duration: 850,
      easing: Easing.inOut(Easing.ease),
    });
    glowScale.value = withTiming(1.06, {
      duration: 850,
      easing: Easing.inOut(Easing.ease),
    });

    const timer = setTimeout(() => {
      setMinDurationElapsed(true);
    }, MIN_LAUNCH_SPLASH_MS);
    return () => clearTimeout(timer);
  }, [glowOpacity, glowScale, skipInTests]);

  const canExit = appReady && minDurationElapsed;

  useEffect(() => {
    if (!canExit || dismissed || skipInTests) return undefined;
    if (process.env.JEST_WORKER_ID) {
      const doneTimer = setTimeout(() => setDismissed(true), EXIT_DURATION_MS);
      return () => clearTimeout(doneTimer);
    }
    overlayScale.value = withTiming(1.03, {
      duration: EXIT_DURATION_MS,
      easing: Easing.out(Easing.cubic),
    });
    overlayOpacity.value = withTiming(
      0,
      {
        duration: EXIT_DURATION_MS,
        easing: Easing.out(Easing.cubic),
      },
      (finished) => {
        if (finished) {
          runOnJS(setDismissed)(true);
        }
      },
    );
    const fallback = setTimeout(() => setDismissed(true), EXIT_DURATION_MS + 60);
    return () => clearTimeout(fallback);
  }, [canExit, dismissed, overlayOpacity, overlayScale, skipInTests]);

  const overlayAnimatedStyle = useAnimatedStyle(() => ({
    opacity: overlayOpacity.value,
    transform: [{ scale: overlayScale.value }],
  }));

  const glowAnimatedStyle = useAnimatedStyle(() => ({
    opacity: glowOpacity.value,
    transform: [{ scale: glowScale.value }],
  }));

  const iconAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: iconScale.value }],
  }));

  if (dismissed || skipInTests) {
    return null;
  }

  return (
    <Reanimated.View
      accessibilityLabel="TimeMate 启动加载"
      onLayout={handleOverlayLayout}
      pointerEvents={canExit ? 'none' : 'auto'}
      style={[styles.overlay, overlayAnimatedStyle]}
    >
      <View style={styles.centerStage}>
        <Reanimated.Image
          source={GLOW_ASSET}
          resizeMode="contain"
          style={[styles.diffusedGlow, glowAnimatedStyle]}
        />
        <Reanimated.View style={[styles.iconFrame, iconAnimatedStyle]}>
          <Image source={APP_ICON} style={styles.iconImage} resizeMode="cover" />
        </Reanimated.View>
        <View style={styles.wordmarkWrap}>
          <Text style={styles.title}>TimeMate</Text>
        </View>
      </View>
    </Reanimated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 999,
    backgroundColor: colors.desk,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerStage: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  diffusedGlow: {
    position: 'absolute',
    width: 340,
    height: 340,
  },
  iconFrame: {
    width: 120,
    height: 120,
    borderRadius: 28,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(221, 161, 94, 0.36)',
    backgroundColor: colors.surface,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.45,
    shadowRadius: 24,
    elevation: 12,
  },
  iconImage: {
    width: '100%',
    height: '100%',
  },
  wordmarkWrap: {
    marginTop: spacing.x4,
    alignItems: 'center',
  },
  title: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
});
