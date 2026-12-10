/**
 * 玩偶灯语大爱心（v4 票07）：单颗饱满发光 SVG 爱心，替代 5×5 点阵盘。
 *
 * 三层光效（胆量只花在这里，周围保持安静）：
 * 1. 径向 Halo —— 状态色自心后晕开，亮度/呼吸/轻拍联动胀缩；
 * 2. 饱和心体 —— 径向渐变（左上亮芯 → 状态色 → 右下深一档），
 *    缓慢呼吸微胀缩，轻拍 scale 1.0 → 1.12；
 * 3. 左上玻璃高光 —— 斜置椭圆奶白渐变 + 小 specular 点，像玻璃罩
 *    里的一盏灯，而不是一张贴纸。
 * 轻拍另荡出一圈同色光波环。状态值与硬件映射不变（protocol 层
 * 5×5 矩阵仍在，只是不再渲染）。
 *
 * 动画走 Reanimated 共享值驱动 wrapper 的 opacity/transform，
 * 不碰 SVG 属性动画；worklet 内调用的每个函数都带 'worklet'
 * 标记（glowingHeart.ts / heartMatrix.ts，闪退教训）。
 */
import { useEffect, useId } from 'react';
import {
  AccessibilityInfo,
  Platform,
  Pressable,
  StyleSheet,
} from 'react-native';
import Reanimated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, {
  Defs,
  Ellipse,
  LinearGradient as SvgLinearGradient,
  Path,
  RadialGradient,
  Stop,
} from 'react-native-svg';

import {
  heartBodyOpacityFor,
  heartHaloOpacityFor,
  heartHaloScaleFor,
  heartRippleOpacityAt,
  heartRippleScaleAt,
  heartScaleFor,
} from './glowingHeart';
import {
  PULSE_DURATION_MS,
  clampBrightnessPercent,
  mixHex,
} from './heartMatrix';

const STAGE_SIZE = 224;
const HALO_SIZE = 248;
const HEART_SIZE = 192;
const RIPPLE_SIZE = 188;

/** 饱满爱心路径（viewBox 200×200）：双瓣圆润、底部收尖不扎人。 */
const HEART_PATH =
  'M100 174 C58 141 27 113 27 74 C27 47 46 29 70 29 ' +
  'C86 29 97 38 100 50 C103 38 114 29 130 29 ' +
  'C154 29 173 47 173 74 C173 113 142 141 100 174 Z';

export interface GlowingHeartProps {
  /** 爱心主灯色（theme.dollLights[state]，8 态色值见规格）。 */
  color: string;
  /** 呼吸周期（秒），取 theme.dollBreathDurations[state]。 */
  breathingSeconds: number;
  /** 灯效亮度 10–100，Slider 实时联动心体与光晕。 */
  brightnessPercent: number;
  /** 递增即触发一次轻拍膨胀 + 光波；0 表示未触发过。 */
  pulseKey: number;
  /** 轻拍大爱心本身同样触发传暖。 */
  onPress?: () => void;
  accessibilityLabel?: string;
}

export function GlowingHeart({
  color,
  breathingSeconds,
  brightnessPercent,
  pulseKey,
  onPress,
  accessibilityLabel,
}: GlowingHeartProps) {
  const breath = useSharedValue(0.45);
  const brightness = useSharedValue(
    clampBrightnessPercent(brightnessPercent) / 100,
  );
  /** -1 = 无脉冲；否则为 0–1 的脉冲进度（2200ms 走完）。 */
  const pulse = useSharedValue(-1);

  // 渐变 id 按实例唯一，避免同屏多颗心串色。
  const uid = useId().replace(/[^A-Za-z0-9]/g, '');
  const haloId = `heartHalo-${uid}`;
  const bodyId = `heartBody-${uid}`;
  const glassId = `heartGlass-${uid}`;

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

  // pulseKey 递增 → 一次 2200ms 轻拍脉冲；硬件事件由调用方只调一次。
  useEffect(() => {
    if (pulseKey <= 0 || process.env.JEST_WORKER_ID) return;
    pulse.value = 0;
    pulse.value = withTiming(1, {
      duration: PULSE_DURATION_MS,
      easing: Easing.linear,
    });
  }, [pulseKey, pulse]);

  const haloStyle = useAnimatedStyle(() => {
    const elapsed = pulse.value < 0 ? null : pulse.value * PULSE_DURATION_MS;
    return {
      opacity: heartHaloOpacityFor(brightness.value * 100, breath.value, elapsed),
      transform: [
        { scale: heartHaloScaleFor(brightness.value * 100, breath.value, elapsed) },
      ],
    };
  });

  const bodyStyle = useAnimatedStyle(() => {
    const elapsed = pulse.value < 0 ? null : pulse.value * PULSE_DURATION_MS;
    return {
      opacity: heartBodyOpacityFor(brightness.value * 100, breath.value, elapsed),
      transform: [{ scale: heartScaleFor(breath.value, elapsed) }],
    };
  });

  const rippleStyle = useAnimatedStyle(() => {
    const elapsed = pulse.value < 0 ? null : pulse.value * PULSE_DURATION_MS;
    return {
      opacity: heartRippleOpacityAt(elapsed),
      transform: [{ scale: heartRippleScaleAt(elapsed) }],
    };
  });

  // 心体渐变两端：亮芯向奶白提亮、底部向深棕沉一档，状态色居中饱和。
  const brightCore = mixHex(color, '#FFF3E0', 0.55);
  const deepEdge = mixHex(color, '#3A1E12', 0.38);

  return (
    <Pressable
      testID="doll-glowing-heart"
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? '发光大爱心，轻拍传暖'}
      onPress={onPress}
      style={({ pressed }) => [styles.stage, pressed && styles.pressed]}
    >
      {/* 第一层：径向 Halo */}
      <Reanimated.View
        testID="heart-halo"
        pointerEvents="none"
        style={[styles.halo, haloStyle]}
      >
        <Svg width={HALO_SIZE} height={HALO_SIZE} viewBox="0 0 248 248">
          <Defs>
            <RadialGradient id={haloId} cx="50%" cy="46%" r="50%">
              <Stop offset="0%" stopColor={color} stopOpacity={0.55} />
              <Stop offset="45%" stopColor={color} stopOpacity={0.22} />
              <Stop offset="72%" stopColor={color} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Ellipse cx={124} cy={118} rx={120} ry={112} fill={`url(#${haloId})`} />
        </Svg>
      </Reanimated.View>

      {/* 轻拍光波环 */}
      <Reanimated.View
        testID="heart-ripple"
        pointerEvents="none"
        style={[styles.ripple, { borderColor: color }, rippleStyle]}
      />

      {/* 第二层饱和心体 + 第三层左上玻璃高光 */}
      <Reanimated.View
        testID="heart-body"
        pointerEvents="none"
        style={bodyStyle}
      >
        <Svg width={HEART_SIZE} height={HEART_SIZE} viewBox="0 0 200 200">
          <Defs>
            <RadialGradient id={bodyId} cx="38%" cy="28%" r="78%">
              <Stop offset="0%" stopColor={brightCore} />
              <Stop offset="42%" stopColor={color} />
              <Stop offset="100%" stopColor={deepEdge} />
            </RadialGradient>
            <SvgLinearGradient id={glassId} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0%" stopColor="#FFFFFF" stopOpacity={0.75} />
              <Stop offset="100%" stopColor="#FFFFFF" stopOpacity={0} />
            </SvgLinearGradient>
          </Defs>
          <Path
            d={HEART_PATH}
            fill={`url(#${bodyId})`}
            stroke="rgba(255, 255, 255, 0.35)"
            strokeWidth={1.5}
          />
          {/* 左上玻璃高光（心尖底部内反射已删：未裁剪椭圆溢出收尖
              轮廓，截图呈灰褐横椭圆污渍） */}
          <Ellipse
            testID="heart-glass-highlight"
            cx={70}
            cy={60}
            rx={34}
            ry={17}
            fill={`url(#${glassId})`}
            transform="rotate(-28 70 60)"
          />
          <Ellipse cx={56} cy={48} rx={7} ry={4.5} fill="#FFFFFF" opacity={0.85} />
        </Svg>
      </Reanimated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  stage: {
    width: STAGE_SIZE,
    height: STAGE_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  halo: {
    position: 'absolute',
    width: HALO_SIZE,
    height: HALO_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ripple: {
    position: 'absolute',
    width: RIPPLE_SIZE,
    height: RIPPLE_SIZE,
    borderRadius: RIPPLE_SIZE / 2,
    borderWidth: 2,
  },
  pressed: {
    opacity: 0.94,
  },
});
