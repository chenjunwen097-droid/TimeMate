/**
 * 玩偶灯语 5×5 爱心点阵（第二轮打磨 §六）。
 *
 * - 统一爱心矩阵（protocol.HEART_MATRIX_5X5），仅灯色随状态变；
 * - 缓慢呼吸：react-native-reanimated 共享值驱动，周期取
 *   theme.dollBreathDurations（由 light.tsx 传入）；
 * - 每颗亮灯三层质感：外围同色径向光晕 Halo + 中层饱和灯珠本体 +
 *   中心微白高光芯；浅色模式点阵盘仍为深咖哑光底（boardColor 由调用方传
 *   theme.surface.matrixBoard，浅色 #2A2018）；
 * - 轻拍脉冲：pulseKey 递增触发一次 2200ms 高亮脉冲（0–300ms 冲至
 *   1.45×、300–700ms 高位微颤、700–2200ms 回落），灯色向藕粉/暖白
 *   高光混合，背后同步泛出一圈扩散暖光波纹。
 */
import { useEffect } from 'react';
import {
  AccessibilityInfo,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import Reanimated, {
  Easing,
  cancelAnimation,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import {
  HEART_MATRIX_5X5,
  PULSE_DURATION_MS,
  PULSE_HIGHLIGHT_PINK,
  clampBrightnessPercent,
  haloOpacityFor,
  haloScaleFor,
  ledBrightness01,
  pulseHighlightColor,
  pulseHighlightMixAt,
} from './heartMatrix';

const FRAME_SIZE = 140;
const GRID_SIZE = 110;
const CELL_SIZE = 22;
const LED_SIZE = 14;
const HALO_SIZE = 30;
const CORE_SIZE = 5;
const RIPPLE_SIZE = 156;

export interface HeartMatrixProps {
  /** 5×5 点阵（25 格），默认统一爱心矩阵。 */
  matrix?: readonly number[];
  /** 爱心主灯色（theme.dollLights[state]）。 */
  color: string;
  /** 呼吸周期（秒），取 theme.dollBreathDurations[state]。 */
  breathingSeconds: number;
  /** 灯效亮度 10–100，Slider 实时联动。 */
  brightnessPercent: number;
  /** 递增即触发一次轻拍脉冲；0 表示未触发过。 */
  pulseKey: number;
  /** 点阵盘底色（theme.surface.matrixBoard，浅色 #2A2018）。 */
  boardColor: string;
  /** 点阵盘描边色（theme.border.subtle）。 */
  borderColor?: string;
  /** 熄灭灯珠色（theme.surface.matrixLedOff）。 */
  offColor: string;
  /** 轻拍点阵本身同样触发传暖脉冲。 */
  onPress?: () => void;
  accessibilityLabel?: string;
}

interface LedCellProps {
  lit: boolean;
  color: string;
  highlightColor: string;
  offColor: string;
  breath: SharedValue<number>;
  pulse: SharedValue<number>;
  brightness: SharedValue<number>;
}

function LedCell({
  lit,
  color,
  highlightColor,
  offColor,
  breath,
  pulse,
  brightness,
}: LedCellProps) {
  const haloStyle = useAnimatedStyle(() => {
    const elapsed = pulse.value < 0 ? null : pulse.value * PULSE_DURATION_MS;
    return {
      opacity: lit ? haloOpacityFor(brightness.value * 100, breath.value, elapsed) : 0,
      transform: [
        { scale: haloScaleFor(brightness.value * 100, breath.value, elapsed) },
      ],
    };
  });

  const bodyStyle = useAnimatedStyle(() => {
    const elapsed = pulse.value < 0 ? null : pulse.value * PULSE_DURATION_MS;
    return {
      opacity: lit
        ? ledBrightness01(brightness.value * 100, breath.value, elapsed)
        : 1,
      backgroundColor: interpolateColor(
        elapsed == null ? 0 : pulseHighlightMixAt(elapsed),
        [0, 1],
        [color, highlightColor],
      ),
    };
  });

  if (!lit) {
    return (
      <View style={styles.cell}>
        <View style={[styles.ledOff, { backgroundColor: offColor }]} />
      </View>
    );
  }

  return (
    <View style={styles.cell}>
      <Reanimated.View
        pointerEvents="none"
        style={[styles.halo, { backgroundColor: color }, haloStyle]}
      />
      <Reanimated.View pointerEvents="none" style={[styles.ledBody, bodyStyle]}>
        <View style={styles.ledCore} />
      </Reanimated.View>
    </View>
  );
}

export function HeartMatrix({
  matrix = HEART_MATRIX_5X5,
  color,
  breathingSeconds,
  brightnessPercent,
  pulseKey,
  boardColor,
  borderColor = 'rgba(255, 255, 255, 0.08)',
  offColor,
  onPress,
  accessibilityLabel,
}: HeartMatrixProps) {
  const breath = useSharedValue(0.45);
  const brightness = useSharedValue(clampBrightnessPercent(brightnessPercent) / 100);
  /** -1 = 无脉冲；否则为 0–1 的脉冲进度（2200ms 走完）。 */
  const pulse = useSharedValue(-1);

  // 缓慢呼吸循环：半周期 = 呼吸时长 / 2，往返构成完整呼吸。
  useEffect(() => {
    if (process.env.JEST_WORKER_ID) {
      breath.value = 0.5;
      return undefined;
    }
    let cancelled = false;
    const startLoop = () => {
      if (cancelled) return;
      breath.value = withRepeat(
        withTiming(1, {
          duration: (breathingSeconds * 1000) / 2,
          easing: Easing.inOut(Easing.cubic),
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
        breath.value = 0.5;
        return undefined;
      }
      startLoop();
      return () => {
        cancelled = true;
        cancelAnimation(breath);
      };
    }
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (reduced) {
          breath.value = 0.5;
          return;
        }
        startLoop();
      })
      .catch(() => {
        startLoop();
      });
    return () => {
      cancelled = true;
      cancelAnimation(breath);
    };
  }, [breathingSeconds, breath]);

  // Slider 亮度平滑跟随（120ms 渡让拖动不跳变）。
  useEffect(() => {
    const target = clampBrightnessPercent(brightnessPercent) / 100;
    if (process.env.JEST_WORKER_ID) {
      brightness.value = target;
      return;
    }
    brightness.value = withTiming(target, { duration: 120 });
  }, [brightnessPercent, brightness]);

  // pulseKey 递增 → 一次 2200ms 脉冲；硬件事件由调用方只调一次 sendPatWarmth。
  useEffect(() => {
    if (pulseKey <= 0 || process.env.JEST_WORKER_ID) return;
    pulse.value = 0;
    pulse.value = withTiming(1, {
      duration: PULSE_DURATION_MS,
      easing: Easing.linear,
    });
  }, [pulseKey, pulse]);

  const rippleStyle = useAnimatedStyle(() => {
    const progress = pulse.value;
    if (progress < 0) return { opacity: 0, transform: [{ scale: 1 }] };
    // 波纹在前 1200ms 内扩散并淡出。
    const ripple = Math.min(1, (progress * PULSE_DURATION_MS) / 1200);
    return {
      opacity: 0.5 * (1 - ripple),
      transform: [{ scale: 1 + 0.85 * ripple }],
    };
  });

  const highlightColor = pulseHighlightColor(color);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? '爱心灯阵，轻拍传暖'}
      onPress={onPress}
      style={({ pressed }) => [
        styles.frame,
        { backgroundColor: boardColor, borderColor },
        pressed && styles.pressed,
      ]}
    >
      <Reanimated.View
        pointerEvents="none"
        style={[
          styles.ripple,
          { borderColor: PULSE_HIGHLIGHT_PINK },
          rippleStyle,
        ]}
      />
      <View style={styles.grid}>
        {matrix.map((lit, index) => (
          <LedCell
            key={index}
            lit={lit === 1}
            color={color}
            highlightColor={highlightColor}
            offColor={offColor}
            breath={breath}
            pulse={pulse}
            brightness={brightness}
          />
        ))}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  frame: {
    width: FRAME_SIZE,
    height: FRAME_SIZE,
    borderRadius: 22,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  ripple: {
    position: 'absolute',
    width: RIPPLE_SIZE,
    height: RIPPLE_SIZE,
    borderRadius: RIPPLE_SIZE / 2,
    borderWidth: 2,
  },
  grid: {
    width: GRID_SIZE,
    height: GRID_SIZE,
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  cell: {
    width: CELL_SIZE,
    height: CELL_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  halo: {
    position: 'absolute',
    width: HALO_SIZE,
    height: HALO_SIZE,
    borderRadius: HALO_SIZE / 2,
  },
  ledBody: {
    width: LED_SIZE,
    height: LED_SIZE,
    borderRadius: LED_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ledCore: {
    width: CORE_SIZE,
    height: CORE_SIZE,
    borderRadius: CORE_SIZE / 2,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
  },
  ledOff: {
    width: LED_SIZE,
    height: LED_SIZE,
    borderRadius: LED_SIZE / 2,
  },
  pressed: {
    opacity: 0.92,
  },
});
