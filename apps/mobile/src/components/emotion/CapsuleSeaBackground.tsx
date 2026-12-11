import { LinearGradient } from 'expo-linear-gradient';
import { useEffect } from 'react';
import { AccessibilityInfo, Image, Platform, StyleSheet } from 'react-native';
import Reanimated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg';

const SEA_BG_DARK = require('../../../assets/emotion/sea-bg-dark.webp');
const SEA_BG_LIGHT = require('../../../assets/emotion/sea-bg-light.webp');

/**
 * 纵深海景背景（capsule-sea-v6 票03 + 方向A底图）：
 * 生成海景底图 cover 铺满海景区（深色夜海波光/光柱焦散/沙底，
 * 浅色清晨浅海阳光/焦散/暖沙），三层胶囊位置对齐底图分区
 * （海面波光带约上29%/水下中层/沙底约下28%）；
 * 动态层叠加：焦散光纹两层错速漂移、气泡微粒上升、海面波光闪烁。
 * 只动 transform/opacity，单一共享时钟驱动全部动态与胶囊浮动。
 */
export const SEA_GRADIENT_DARK = ['#0B2233', '#0A2E42', '#0C3A4A', '#123B3A', '#1A2E28'];
export const SEA_GRADIENT_LIGHT = [
  '#DFF2F0',
  '#BFE6E4',
  '#A8DCD8',
  '#B9DCC8',
  '#E8D9B0',
  '#EAD3A4',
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

/** 气泡微粒（确定性位置）：水下中层为主，上升由共享时钟驱动。 */
const BUBBLES: { cx: number; cy: number; r: number; o: number }[] = [
  { cx: 52, cy: 760, r: 3.2, o: 0.5 }, { cx: 118, cy: 700, r: 2.2, o: 0.4 },
  { cx: 176, cy: 790, r: 4, o: 0.45 }, { cx: 238, cy: 720, r: 2.6, o: 0.5 },
  { cx: 302, cy: 780, r: 3.4, o: 0.42 }, { cx: 348, cy: 690, r: 2, o: 0.38 },
  { cx: 84, cy: 620, r: 2.4, o: 0.36 }, { cx: 268, cy: 600, r: 2.8, o: 0.34 },
  { cx: 150, cy: 560, r: 1.8, o: 0.3 }, { cx: 330, cy: 540, r: 2.2, o: 0.3 },
];

/** 海面波光闪烁点：只在海面波光带（上约29%）内。 */
const SPARKLES: { cx: number; cy: number; rx: number; o: number }[] = [
  { cx: 70, cy: 96, rx: 16, o: 0.8 }, { cx: 160, cy: 70, rx: 12, o: 0.65 },
  { cx: 250, cy: 112, rx: 18, o: 0.85 }, { cx: 330, cy: 84, rx: 13, o: 0.7 },
  { cx: 110, cy: 150, rx: 14, o: 0.6 }, { cx: 300, cy: 168, rx: 15, o: 0.62 },
  { cx: 205, cy: 196, rx: 12, o: 0.5 }, { cx: 45, cy: 205, rx: 10, o: 0.45 },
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

  // 气泡上升：两组相位错开，上升至水面带淡出、底部淡入，无跳变。
  const bubblesAStyle = useAnimatedStyle(() => {
    const f = value.value % 1;
    return {
      opacity: Math.sin(f * Math.PI) * 0.9,
      transform: [{ translateY: -f * 300 }, { translateX: Math.sin(f * Math.PI * 4) * 6 }],
    };
  });
  const bubblesBStyle = useAnimatedStyle(() => {
    const f = (value.value + 0.5) % 1;
    return {
      opacity: Math.sin(f * Math.PI) * 0.75,
      transform: [{ translateY: -f * 300 }, { translateX: Math.cos(f * Math.PI * 4) * 6 }],
    };
  });
  // 海面闪烁：快周期明暗（6 周期/圈）。
  const sparkleStyle = useAnimatedStyle(() => ({
    opacity: 0.35 + 0.65 * Math.abs(Math.sin(value.value * Math.PI * 6)),
  }));

  // 焦散光斑走径向渐变羽化（中心亮→边缘透明），不画硬边椭圆。
  const farStop = isDark ? '#9FD8E8' : '#FFFFFF';
  const nearStop = isDark ? '#C8ECF4' : '#FFF3D6';

  return (
    <>
      <LinearGradient
        colors={(isDark ? SEA_GRADIENT_DARK : SEA_GRADIENT_LIGHT) as [string, string, ...string[]]}
        locations={isDark ? [0, 0.3, 0.58, 0.82, 1] : [0, 0.24, 0.48, 0.7, 0.88, 1]}
        style={StyleSheet.absoluteFill}
      />
      <Image
        source={isDark ? SEA_BG_DARK : SEA_BG_LIGHT}
        resizeMode="cover"
        style={styles.bgImage}
        accessibilityIgnoresInvertColors
      />
      <Reanimated.View
        pointerEvents="none"
        testID="caustics-far"
        style={[styles.causticsLayer, farStyle]}
      >
        <Svg viewBox="0 0 390 844" preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
          <Defs>
            <RadialGradient id="causticsFarGrad" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor={farStop} stopOpacity={isDark ? 0.16 : 0.4} />
              <Stop offset="62%" stopColor={farStop} stopOpacity={isDark ? 0.06 : 0.16} />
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
                <Stop offset="0%" stopColor={nearStop} stopOpacity={isDark ? 0.2 : 0.32} />
                <Stop offset="62%" stopColor={nearStop} stopOpacity={isDark ? 0.08 : 0.14} />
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
      {dense ? null : (
        <>
          {[bubblesAStyle, bubblesBStyle].map((style, group) => (
            <Reanimated.View
              key={group}
              pointerEvents="none"
              testID={group === 0 ? 'sea-bubbles' : undefined}
              style={[styles.causticsLayer, style]}
            >
              <Svg viewBox="0 0 390 844" preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
                {BUBBLES.map((bubble, index) => (
                  <Circle
                    key={index}
                    cx={bubble.cx + group * 22}
                    cy={bubble.cy}
                    r={bubble.r}
                    fill="none"
                    stroke={isDark ? 'rgba(200,236,244,0.8)' : 'rgba(255,255,255,0.9)'}
                    strokeWidth={1}
                    opacity={bubble.o}
                  />
                ))}
              </Svg>
            </Reanimated.View>
          ))}
          <Reanimated.View
            pointerEvents="none"
            testID="sea-sparkle"
            style={[styles.causticsLayer, sparkleStyle]}
          >
            <Svg viewBox="0 0 390 844" preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
              <Defs>
                <RadialGradient id="sparkleGrad" cx="50%" cy="50%" r="50%">
                  <Stop offset="0%" stopColor="#FFFFFF" stopOpacity={0.95} />
                  <Stop offset="100%" stopColor="#FFFFFF" stopOpacity={0} />
                </RadialGradient>
              </Defs>
              {SPARKLES.map((spot, index) => (
                <Ellipse
                  key={index}
                  cx={spot.cx}
                  cy={spot.cy}
                  rx={spot.rx}
                  ry={1.6}
                  fill="url(#sparkleGrad)"
                  opacity={spot.o}
                />
              ))}
            </Svg>
          </Reanimated.View>
        </>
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
  bgImage: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
  },
  causticsLayer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: -48,
    right: -48,
  },
});
