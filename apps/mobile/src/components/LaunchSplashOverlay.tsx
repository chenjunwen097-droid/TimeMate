import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, Text } from 'react-native';
import Reanimated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

import { colors, fonts, spacing } from '@/theme';
import { DARK_THEME } from '@/theme/themeTokens';

export const MIN_LAUNCH_SPLASH_MS = 1100;
const EXIT_DURATION_MS = 280;
// 原生 splash 的 Logo 在屏幕正中心且无标题。JS 遮罩起始帧必须同位置：
// 标题绝对定位不占位，Logo 不被顶高；待原生淡出（约 300ms）后，
// 整组再平滑上移半个标题块高度并淡入标题，避免双影瞬移。
const WORDMARK_HEIGHT = 30;
const HANDOFF_RISE_DP = (spacing.x4 + WORDMARK_HEIGHT) / 2;
const HANDOFF_DELAY_MS = 350;
const HANDOFF_DURATION_MS = 600;
// 与原生 expo-splash-screen 同一张透明底 Logo（四角 Alpha=0）；
// 不透明 icon.png 会在底色上闪现黑色方框（UI v4 票 01）。
const SPLASH_LOGO = require('../../assets/splash-icon.png');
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
  const stageTranslateY = useSharedValue(0);
  const wordmarkOpacity = useSharedValue(0);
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
    stageTranslateY.value = withDelay(
      HANDOFF_DELAY_MS,
      withTiming(-HANDOFF_RISE_DP, {
        duration: HANDOFF_DURATION_MS,
        easing: Easing.inOut(Easing.ease),
      }),
    );
    wordmarkOpacity.value = withDelay(
      HANDOFF_DELAY_MS,
      withTiming(1, {
        duration: HANDOFF_DURATION_MS,
        easing: Easing.inOut(Easing.ease),
      }),
    );

    const timer = setTimeout(() => {
      setMinDurationElapsed(true);
    }, MIN_LAUNCH_SPLASH_MS);
    return () => clearTimeout(timer);
  }, [glowOpacity, glowScale, skipInTests, stageTranslateY, wordmarkOpacity]);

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

  const stageAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: stageTranslateY.value }],
  }));

  const wordmarkAnimatedStyle = useAnimatedStyle(() => ({
    opacity: wordmarkOpacity.value,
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
      <Reanimated.View style={[styles.centerStage, stageAnimatedStyle]}>
        <Reanimated.Image
          source={GLOW_ASSET}
          resizeMode="contain"
          style={[styles.diffusedGlow, glowAnimatedStyle]}
        />
        <Reanimated.View style={[styles.iconFrame, iconAnimatedStyle]}>
          <Image source={SPLASH_LOGO} style={styles.iconImage} resizeMode="contain" />
        </Reanimated.View>
        <Reanimated.View style={[styles.wordmarkWrap, wordmarkAnimatedStyle]}>
          <Text style={styles.title}>TimeMate</Text>
        </Reanimated.View>
      </Reanimated.View>
    </Reanimated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 999,
    // 与原生 splash 底色统一 #160F09（baseGradient 起点），放弃浅色启动页。
    backgroundColor: DARK_THEME.bg.baseGradient[0],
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
  // 透明底 Logo 直接落在底色上，不再套卡片框（框底色即黑方框来源之一）。
  // 120 与原生 imageWidth 一致，原生→JS 过渡时 Logo 尺寸不跳变。
  iconFrame: {
    width: 120,
    height: 120,
  },
  iconImage: {
    width: '100%',
    height: '100%',
  },
  // 绝对定位在 Logo 下方，不参与 centerStage 布局，
  // 否则会把 Logo 顶离屏幕正中心，与原生 splash 错位瞬移。
  wordmarkWrap: {
    position: 'absolute',
    top: 120 + spacing.x4,
    left: -80,
    right: -80,
    alignItems: 'center',
  },
  title: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 24,
    lineHeight: WORDMARK_HEIGHT,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
});
