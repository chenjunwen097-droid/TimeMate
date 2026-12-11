import { LinearGradient } from 'expo-linear-gradient';
import { useEffect } from 'react';
import { AccessibilityInfo, Platform, StyleSheet } from 'react-native';
import Reanimated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Defs, Ellipse, Path, RadialGradient, Stop } from 'react-native-svg';

/**
 * 纵深海景背景（capsule-sea-v6 票03）：
 * 一屏三层渐变过渡（无硬分界线）+ 焦散光纹两层错速横向漂移
 * （远层慢、近层快），深色夜海暖金、浅色清晨乳白+香槟金；
 * 光纹密度随深度递减，海底加暗角罩。只动 transform/opacity，
 * 单一共享时钟（useCapsuleSeaClock）驱动光纹与全部胶囊浮动，
 * 不为每枚胶囊开独立定时器。
 */
export const SEA_GRADIENT_DARK = ['#2A1C10', '#24180E', '#1E140B', '#160F09', '#0E0905'];
export const SEA_GRADIENT_LIGHT = [
  '#FFF8EC',
  '#FCE9CF',
  '#F8DDB9',
  '#F0CDA0',
  '#E4B98A',
  '#D9AC79',
];

/** 共享时钟周期：12s 一圈；海面浮动 3 周期/圈、浅滩 2 周期/圈，均为整数倍无跳变。 */
export const CAPSULE_SEA_CLOCK_PERIOD_MS = 12000;

/**
 * 海景共享时钟：0..1 线性循环的 shared value。
 * - active=false（页面失焦/弹窗打开）暂停，回焦从当前相位恢复；
 * - 系统减少动态效果（Web prefers-reduced-motion / 原生 Reduce Motion）静止；
 * - Jest 环境不启动循环动画，保持静态可测。
 */
export function useCapsuleSeaClock(active: boolean): SharedValue<number> {
  const clock = useSharedValue(0);

  useEffect(() => {
    if (!active || process.env.JEST_WORKER_ID) {
      cancelAnimation(clock);
      return undefined;
    }
    let cancelled = false;
    const startLoop = () => {
      if (cancelled) return;
      clock.value = withRepeat(
        withTiming(clock.value + 1, {
          duration: CAPSULE_SEA_CLOCK_PERIOD_MS,
          easing: Easing.linear,
        }),
        -1,
        false,
      );
    };
    if (Platform.OS === 'web') {
      const reduced =
        typeof globalThis.window !== 'undefined' &&
        typeof globalThis.window.matchMedia === 'function' &&
        globalThis.window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (!reduced) startLoop();
      return () => {
        cancelled = true;
        cancelAnimation(clock);
      };
    }
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (!reduced) startLoop();
      })
      .catch(() => startLoop());
    return () => {
      cancelled = true;
      cancelAnimation(clock);
    };
  }, [active, clock]);

  return clock;
}

/** 焦散光斑（确定性位置，避免渲染随机）：上层密、下层疏，深度即密度。 */
const CAUSTICS_FAR: { cx: number; cy: number; rx: number; ry: number; o: number }[] = [
  { cx: 60, cy: 90, rx: 70, ry: 14, o: 0.5 },
  { cx: 210, cy: 70, rx: 90, ry: 16, o: 0.45 },
  { cx: 340, cy: 110, rx: 64, ry: 12, o: 0.4 },
  { cx: 120, cy: 190, rx: 80, ry: 13, o: 0.35 },
  { cx: 290, cy: 215, rx: 74, ry: 12, o: 0.3 },
  { cx: 70, cy: 330, rx: 66, ry: 11, o: 0.24 },
  { cx: 250, cy: 360, rx: 82, ry: 12, o: 0.2 },
  { cx: 150, cy: 500, rx: 70, ry: 10, o: 0.13 },
  { cx: 320, cy: 540, rx: 60, ry: 9, o: 0.1 },
  { cx: 110, cy: 680, rx: 64, ry: 9, o: 0.07 },
];

const CAUSTICS_NEAR: { cx: number; cy: number; rx: number; ry: number; o: number }[] = [
  { cx: 110, cy: 130, rx: 46, ry: 9, o: 0.65 },
  { cx: 270, cy: 155, rx: 54, ry: 10, o: 0.6 },
  { cx: 40, cy: 250, rx: 42, ry: 8, o: 0.45 },
  { cx: 200, cy: 285, rx: 50, ry: 9, o: 0.4 },
  { cx: 350, cy: 300, rx: 40, ry: 8, o: 0.36 },
  { cx: 140, cy: 430, rx: 44, ry: 8, o: 0.24 },
  { cx: 300, cy: 470, rx: 38, ry: 7, o: 0.18 },
  { cx: 90, cy: 610, rx: 40, ry: 7, o: 0.12 },
];

interface CapsuleSeaBackgroundProps {
  isDark: boolean;
  /** 共享时钟；缺省静止（独立预览/测试）。 */
  clock?: SharedValue<number>;
  /** 胶囊总数 >20 的性能降级：关第二层（近层）光纹。 */
  dense?: boolean;
}

export function CapsuleSeaBackground({ isDark, clock, dense = false }: CapsuleSeaBackgroundProps) {
  const fallback = useSharedValue(0.25);
  const value = clock ?? fallback;

  // 远层光纹：慢漂移（1 周期/圈）+ 呼吸明暗。
  const farStyle = useAnimatedStyle(() => {
    const t = value.value;
    return {
      opacity: 0.75 + 0.25 * Math.sin(t * Math.PI * 2),
      transform: [{ translateX: Math.sin(t * Math.PI * 2) * 18 }],
    };
  });
  // 近层光纹：错速漂移（2 周期/圈、相位错开），与远层形成视差。
  const nearStyle = useAnimatedStyle(() => {
    const t = value.value;
    return {
      opacity: 0.7 + 0.3 * Math.sin(t * Math.PI * 4 + 1.3),
      transform: [{ translateX: Math.sin(t * Math.PI * 4 + 1.3) * 28 }],
    };
  });

  // 焦散光斑走径向渐变羽化（中心亮→边缘透明），不画硬边椭圆。
  const farStop = isDark ? '#F4C482' : '#FFFFFF';
  const nearStop = isDark ? '#FFCD8C' : '#E8C48A';
  const waveStroke = isDark ? 'rgba(244,196,130,0.10)' : 'rgba(255,255,255,0.45)';

  return (
    <>
      <LinearGradient
        colors={(isDark ? SEA_GRADIENT_DARK : SEA_GRADIENT_LIGHT) as [string, string, ...string[]]}
        locations={isDark ? [0, 0.3, 0.58, 0.82, 1] : [0, 0.24, 0.48, 0.7, 0.88, 1]}
        style={StyleSheet.absoluteFill}
      />
      <Reanimated.View
        pointerEvents="none"
        testID="caustics-far"
        style={[styles.causticsLayer, farStyle]}
      >
        <Svg viewBox="0 0 390 844" preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
          <Defs>
            <RadialGradient id="causticsFarGrad" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor={farStop} stopOpacity={isDark ? 0.34 : 0.75} />
              <Stop offset="62%" stopColor={farStop} stopOpacity={isDark ? 0.14 : 0.32} />
              <Stop offset="100%" stopColor={farStop} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          {CAUSTICS_FAR.map((spot, index) => (
            <Ellipse
              key={index}
              cx={spot.cx}
              cy={spot.cy}
              rx={spot.rx}
              ry={spot.ry}
              fill="url(#causticsFarGrad)"
              opacity={spot.o}
            />
          ))}
          <Path
            d="M0 150 C 70 128, 140 172, 210 150 S 340 128, 390 150"
            fill="none"
            stroke={waveStroke}
            strokeWidth={2}
          />
          <Path
            d="M0 420 C 80 398, 150 442, 225 420 S 345 398, 390 420"
            fill="none"
            stroke={waveStroke}
            strokeWidth={2}
          />
        </Svg>
      </Reanimated.View>
      {dense ? null : (
        <Reanimated.View
          pointerEvents="none"
          testID="caustics-near"
          style={[styles.causticsLayer, nearStyle]}
        >
          <Svg viewBox="0 0 390 844" preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
            <Defs>
              <RadialGradient id="causticsNearGrad" cx="50%" cy="50%" r="50%">
                <Stop offset="0%" stopColor={nearStop} stopOpacity={isDark ? 0.42 : 0.6} />
                <Stop offset="62%" stopColor={nearStop} stopOpacity={isDark ? 0.18 : 0.26} />
                <Stop offset="100%" stopColor={nearStop} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            {CAUSTICS_NEAR.map((spot, index) => (
              <Ellipse
                key={index}
                cx={spot.cx}
                cy={spot.cy}
                rx={spot.rx}
                ry={spot.ry}
                fill="url(#causticsNearGrad)"
                opacity={spot.o}
              />
            ))}
          </Svg>
        </Reanimated.View>
      )}
      {/* 海底暗角罩：深度压暗，渐变过渡无硬线 */}
      <LinearGradient
        colors={
          isDark
            ? ['rgba(0,0,0,0)', 'rgba(0,0,0,0)', 'rgba(6,4,2,0.42)']
            : ['rgba(120,78,36,0)', 'rgba(120,78,36,0)', 'rgba(120,78,36,0.20)']
        }
        locations={[0, 0.62, 1]}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
    </>
  );
}

const styles = StyleSheet.create({
  causticsLayer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: -48,
    right: -48,
  },
});
