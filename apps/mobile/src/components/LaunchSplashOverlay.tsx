import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Reanimated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { colors, fonts, spacing } from '@/theme';

export const MIN_LAUNCH_SPLASH_MS = 1500;
const EXIT_DURATION_MS = 320;
const APP_ICON = require('../../assets/icon.png');

export function LaunchSplashOverlay({
  appReady,
  forceVisibleForTests = false,
}: {
  appReady: boolean;
  forceVisibleForTests?: boolean;
}) {
  const skipInTests = Boolean(process.env.JEST_WORKER_ID) && !forceVisibleForTests;
  const [minDurationElapsed, setMinDurationElapsed] = useState(skipInTests);
  const [dismissed, setDismissed] = useState(skipInTests);

  const iconScale = useSharedValue(0.88);
  const contentOpacity = useSharedValue(0);
  const glowOpacity = useSharedValue(0.22);
  const glowScale = useSharedValue(0.92);
  const overlayOpacity = useSharedValue(1);
  const overlayScale = useSharedValue(1);

  useEffect(() => {
    if (skipInTests) return undefined;
    iconScale.value = withTiming(1, {
      duration: 520,
      easing: Easing.out(Easing.cubic),
    });
    contentOpacity.value = withTiming(1, {
      duration: 420,
      easing: Easing.out(Easing.cubic),
    });
    glowOpacity.value = withRepeat(
      withSequence(
        withTiming(0.68, { duration: 760, easing: Easing.inOut(Easing.ease) }),
        withTiming(0.36, { duration: 760, easing: Easing.inOut(Easing.ease) }),
      ),
      -1,
      true,
    );
    glowScale.value = withRepeat(
      withSequence(
        withTiming(1.08, { duration: 760, easing: Easing.inOut(Easing.ease) }),
        withTiming(0.96, { duration: 760, easing: Easing.inOut(Easing.ease) }),
      ),
      -1,
      true,
    );

    const timer = setTimeout(() => {
      setMinDurationElapsed(true);
    }, MIN_LAUNCH_SPLASH_MS);
    return () => clearTimeout(timer);
  }, [
    contentOpacity,
    glowOpacity,
    glowScale,
    iconScale,
    skipInTests,
  ]);

  const canExit = appReady && minDurationElapsed;

  useEffect(() => {
    if (!canExit || dismissed || skipInTests) return undefined;
    if (process.env.JEST_WORKER_ID) {
      const doneTimer = setTimeout(() => setDismissed(true), EXIT_DURATION_MS);
      return () => clearTimeout(doneTimer);
    }
    overlayScale.value = withTiming(1.04, {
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
    opacity: contentOpacity.value,
    transform: [{ scale: iconScale.value }],
  }));

  if (dismissed || skipInTests) {
    return null;
  }

  return (
    <Reanimated.View
      accessibilityLabel="TimeMate 启动加载"
      pointerEvents={canExit ? 'none' : 'auto'}
      style={[styles.overlay, overlayAnimatedStyle]}
    >
      <View style={styles.centerStage}>
        <Reanimated.View style={[styles.haloOuter, glowAnimatedStyle]} />
        <Reanimated.View style={[styles.iconFrame, iconAnimatedStyle]}>
          <Image source={APP_ICON} style={styles.iconImage} resizeMode="cover" />
        </Reanimated.View>
        <Reanimated.View style={[styles.wordmarkWrap, { opacity: contentOpacity }]}>
          <Text style={styles.title}>TimeMate</Text>
        </Reanimated.View>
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
  haloOuter: {
    position: 'absolute',
    width: 224,
    height: 224,
    borderRadius: 112,
    backgroundColor: 'rgba(221, 161, 94, 0.24)',
    shadowColor: colors.amberBright,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.55,
    shadowRadius: 42,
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
