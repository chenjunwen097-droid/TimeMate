import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { Animated, StyleSheet } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

/**
 * 漂流瓶海背景（timemate_ui.md §七）：
 * 深色「星夜琥珀海」#160F09→#24180E / #2C1D11→#1E140B / #120B06，
 *   SVG 暖金柔波线 rgba(244,196,130,0.10) + 暖星微粒；
 * 浅色「晨光蜜桃海」#FFF5E8→#FCE6CC / #FADBB8→#F4CCA0 / #E8BE92→#DFB080，
 *   乳白丝绸波浪线 rgba(255,255,255,0.52) + 香槟金晨光粒子。
 * 星光只做一层整体 4s 缓慢呼吸（Jest 环境下不启动动画）。
 */
export const SEA_GRADIENT_DARK = ['#160F09', '#24180E', '#2C1D11', '#1E140B', '#120B06'];
export const SEA_GRADIENT_LIGHT = [
  '#FFF5E8',
  '#FCE6CC',
  '#FADBB8',
  '#F4CCA0',
  '#E8BE92',
  '#DFB080',
];

/** 确定性星位（避免每次渲染随机闪烁，也避免测试快照抖动）。 */
const STARS: { x: number; y: number; r: number; o: number }[] = [
  { x: 28, y: 42, r: 1.6, o: 0.7 },
  { x: 78, y: 96, r: 1.2, o: 0.45 },
  { x: 132, y: 30, r: 1.8, o: 0.6 },
  { x: 168, y: 132, r: 1.1, o: 0.4 },
  { x: 214, y: 58, r: 1.5, o: 0.65 },
  { x: 258, y: 118, r: 1.2, o: 0.45 },
  { x: 302, y: 36, r: 1.7, o: 0.7 },
  { x: 342, y: 96, r: 1.1, o: 0.4 },
  { x: 52, y: 168, r: 1.3, o: 0.5 },
  { x: 108, y: 210, r: 1.0, o: 0.35 },
  { x: 196, y: 188, r: 1.4, o: 0.55 },
  { x: 282, y: 176, r: 1.0, o: 0.35 },
  { x: 330, y: 218, r: 1.3, o: 0.5 },
  { x: 366, y: 150, r: 1.2, o: 0.45 },
];

export function CapsuleSeaBackground({ isDark }: { isDark: boolean }) {
  const [twinkle] = useState(() => new Animated.Value(0.75));

  useEffect(() => {
    if (process.env.JEST_WORKER_ID) return undefined;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(twinkle, { toValue: 1, duration: 2000, useNativeDriver: true }),
        Animated.timing(twinkle, { toValue: 0.6, duration: 2000, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [twinkle]);

  const waveStroke = isDark ? 'rgba(244,196,130,0.10)' : 'rgba(255,255,255,0.52)';
  const starFill = isDark ? 'rgba(244,196,130,0.85)' : 'rgba(212,175,105,0.65)';

  return (
    <>
      <LinearGradient
        colors={(isDark ? SEA_GRADIENT_DARK : SEA_GRADIENT_LIGHT) as [string, string, ...string[]]}
        locations={isDark ? [0, 0.22, 0.48, 0.74, 1] : [0, 0.2, 0.42, 0.64, 0.84, 1]}
        style={StyleSheet.absoluteFill}
      />
      <Svg
        pointerEvents="none"
        viewBox="0 0 390 844"
        preserveAspectRatio="none"
        style={StyleSheet.absoluteFill}
      >
        <Path
          d="M0 118 C 60 98, 120 138, 195 118 S 330 98, 390 118"
          fill="none"
          stroke={waveStroke}
          strokeWidth={2}
        />
        <Path
          d="M0 342 C 70 322, 130 362, 200 342 S 330 322, 390 342"
          fill="none"
          stroke={waveStroke}
          strokeWidth={2}
        />
        <Path
          d="M0 586 C 80 566, 150 606, 220 586 S 340 566, 390 586"
          fill="none"
          stroke={waveStroke}
          strokeWidth={2}
        />
      </Svg>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: twinkle }]}>
        <Svg viewBox="0 0 390 844" preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
          {STARS.map((star, index) => (
            <Circle key={index} cx={star.x} cy={star.y} r={star.r} fill={starFill} opacity={star.o} />
          ))}
        </Svg>
      </Animated.View>
    </>
  );
}
