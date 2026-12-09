import { useEffect } from 'react';
import {
  AccessibilityInfo,
  Image,
  Platform,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Reanimated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { useTheme } from '@/theme/ThemeContext';

const AMBER_GLOW_SOFT = require('../../assets/home/amber-glow-soft.png');

export interface SoftRadialGlowProps {
  size?: number;
  color?: string;
  midColor?: string;
  minOpacity?: number;
  maxOpacity?: number;
  minScale?: number;
  maxScale?: number;
  driftX?: number;
  driftY?: number;
  durationMs?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Cross-platform feathered radial glow.
 * - Web: uses true CSS `radial-gradient(..., transparent 72%)` + `blur` (never a solid circle).
 * - Native: uses pre-baked Gaussian-feathered `amber-glow-soft.png` with zero hard edges.
 */
export function SoftRadialGlow({
  size = 240,
  color = 'rgba(231, 174, 100, 0.36)',
  midColor = 'rgba(217, 148, 76, 0.14)',
  minOpacity = 0.56,
  maxOpacity = 1,
  minScale = 0.96,
  maxScale = 1.07,
  driftX = 0,
  driftY = 0,
  durationMs = 4600,
  style,
}: SoftRadialGlowProps) {
  const progress = useSharedValue(0.45);

  useEffect(() => {
    if (process.env.JEST_WORKER_ID) {
      progress.value = 0.5;
      return undefined;
    }

    let cancelled = false;
    const startLoop = () => {
      if (cancelled) return;
      progress.value = withRepeat(
        withTiming(1, {
          duration: durationMs,
          easing: Easing.inOut(Easing.ease),
        }),
        -1,
        true,
      );
    };

    if (Platform.OS === 'web') {
      const reduced =
        typeof globalThis.window !== 'undefined' &&
        typeof globalThis.window.matchMedia === 'function' &&
        globalThis.window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduced) {
        progress.value = 0.5;
        return undefined;
      }
      startLoop();
      return () => {
        cancelled = true;
      };
    }

    void AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (reduced) {
          progress.value = 0.5;
          return;
        }
        startLoop();
      })
      .catch(() => {
        startLoop();
      });

    return () => {
      cancelled = true;
    };
  }, [durationMs, progress]);

  const animatedStyle = useAnimatedStyle(() => {
    const t = progress.value;
    return {
      opacity: minOpacity + (maxOpacity - minOpacity) * t,
      transform: [
        { translateX: driftX * (t - 0.5) * 2 },
        { translateY: driftY * (t - 0.5) * 2 },
        { scale: minScale + (maxScale - minScale) * t },
      ],
    };
  });

  const webGradientStyle =
    Platform.OS === 'web'
      ? ({
          backgroundImage: `radial-gradient(circle, ${color} 0%, ${midColor} 38%, transparent 72%)`,
          filter: 'blur(16px)',
        } as unknown as ViewStyle)
      : undefined;

  return (
    <Reanimated.View
      pointerEvents="none"
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
        },
        webGradientStyle,
        style,
        animatedStyle,
      ]}
    >
      {Platform.OS !== 'web' ? (
        <Image
          source={AMBER_GLOW_SOFT}
          style={{ width: size, height: size }}
          resizeMode="contain"
        />
      ) : null}
    </Reanimated.View>
  );
}

/** Backwards-compatible alias for existing callers. */
export function BreathingAmberAura(props: SoftRadialGlowProps) {
  return <SoftRadialGlow {...props} />;
}

/**
 * Full-bleed ambient Warm Amber Glow field sitting between the backdrop texture
 * and the frosted GlassCard foreground so glass panels refract living warm light.
 */
export function AmbientGlowField() {
  const { isDark } = useTheme();

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.field]}>
      <SoftRadialGlow
        size={360}
        color={isDark ? 'rgba(231, 174, 100, 0.34)' : 'rgba(245, 204, 139, 0.44)'}
        midColor={isDark ? 'rgba(199, 133, 60, 0.14)' : 'rgba(233, 184, 117, 0.18)'}
        minOpacity={0.62}
        maxOpacity={1}
        driftX={-12}
        driftY={14}
        durationMs={5800}
        style={styles.orbTopRight}
      />
      <SoftRadialGlow
        size={300}
        color={isDark ? 'rgba(217, 148, 76, 0.24)' : 'rgba(245, 214, 168, 0.38)'}
        midColor={isDark ? 'rgba(180, 110, 48, 0.09)' : 'rgba(217, 154, 78, 0.12)'}
        minOpacity={0.5}
        maxOpacity={0.92}
        driftX={12}
        driftY={-10}
        durationMs={6800}
        style={styles.orbMidLeft}
      />
      <SoftRadialGlow
        size={340}
        color={isDark ? 'rgba(231, 174, 100, 0.28)' : 'rgba(245, 204, 139, 0.40)'}
        midColor={isDark ? 'rgba(199, 133, 60, 0.11)' : 'rgba(217, 154, 78, 0.14)'}
        minOpacity={0.55}
        maxOpacity={0.96}
        driftX={-10}
        driftY={-12}
        durationMs={6200}
        style={styles.orbBottomRight}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    overflow: 'hidden',
  },
  orbTopRight: {
    position: 'absolute',
    top: -90,
    right: -100,
  },
  orbMidLeft: {
    position: 'absolute',
    top: '32%',
    left: -110,
  },
  orbBottomRight: {
    position: 'absolute',
    bottom: 30,
    right: -90,
  },
});
