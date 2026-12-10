/**
 * 第二轮打磨 §五.1：全局根背景氛围光（P0）。
 * 全屏 pointerEvents="none" 的 Svg：基底用 theme.bg.baseGradient
 *（深 #160F09→#1D140C / 浅 #FEEFDC→#FBF0E6），叠加 3 个大半径径向
 * 渐变光团（theme.bg.ambientOrbs，深：右上 #4A331E 0.78 / 中右
 * #382515 0.65 / 底部 TabBar 拖底 #805B37 0.52；浅：右上 #F9CFA0 0.85 /
 * 中左 #FCE3C6 0.65 / 右下 #F0C79C 0.82）。
 *
 * 挂载点：AppChrome 的 Screen（每屏底层，只有一屏可见），替代此前
 * Screen 里旧三段 gradients.backdrop + 0.45 透明度的 AmbientGlowField
 *（颜色/位置均与文档不符，且会与本组件双重叠加过曝）。AmbientGlowField
 * 本身保留导出（SoftRadialGlow 仍被首页/灯语/胶囊等处的局部光晕复用），
 * 不再作为全局背景使用。
 */
import { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import { useTheme } from '@/theme/ThemeContext';

export function AmbientBackground() {
  const { theme } = useTheme();
  const uid = useId().replace(/:/g, '');

  return (
    <View
      testID="ambient-background"
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
    >
      <LinearGradient
        colors={theme.bg.baseGradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
        <Defs>
          {theme.bg.ambientOrbs.map((orb, index) => (
            <RadialGradient
              key={index}
              id={`ab_${uid}_${index}`}
              cx={`${orb.cx * 100}%`}
              cy={`${orb.cy * 100}%`}
              rx={`${orb.r * 100}%`}
              ry={`${orb.r * 100}%`}
            >
              <Stop offset="0%" stopColor={orb.color} stopOpacity={orb.opacity} />
              <Stop offset="100%" stopColor={orb.color} stopOpacity="0" />
            </RadialGradient>
          ))}
        </Defs>
        {theme.bg.ambientOrbs.map((orb, index) => (
          <Rect
            key={index}
            width="100%"
            height="100%"
            fill={`url(#ab_${uid}_${index})`}
          />
        ))}
      </Svg>
    </View>
  );
}
