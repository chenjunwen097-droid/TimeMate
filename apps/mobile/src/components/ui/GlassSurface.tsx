/**
 * 分级玻璃容器（P2，ui.md §6）。
 * `level` 强制执行光效克制规范：L1 静谧层无角落光斑，L2 仅左上单向微光，
 * L3 完整暖灯主光晕。theme 由调用方从 ThemeContext 的 `theme` 传入。
 * 与 spec 原文的两处差别：import 路径改为 '@/theme/themeTokens'，
 * 另透传 testID（GlassCard 的调用方依赖它）；其余逻辑逐字落地。
 */
import { useId } from 'react';
import { View, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, RadialGradient, Stop, Rect } from 'react-native-svg';
import { TimeMateTheme, GlassLevel } from '@/theme/themeTokens';

interface GlassSurfaceProps {
  theme: TimeMateTheme;
  /** 1=静谧阅读/列表层（无角落光斑）；2=标准交互卡；3=焦点/仪式感主卡 */
  level?: GlassLevel;
  radius?: number;
  selected?: boolean;
  /**
   * 第二轮打磨 §二：内层内容 View 默认不再加 flex:1（曾导致探索/我的页
   * L2/L3 卡片在 Yoga 下 flexBasis:0 塌陷成 2px 细线）；仅显式传
   * fillHeight={true} 时才加 flex:1 撑满父级高度。
   * 首页功能卡鬼影（home tile ghost slab）：fillHeight 为 true 时，
   * 中间的 LinearGradient 描边层也加 flex:1——否则描边层高度只由
   * 内容决定（70），内层
   * flex:1 在高度不确定的描边层里伸不开，外层 minHeight 撑出的
   * 34dp 死区就会在原生上露出来。只在外层已有确定高度
   * （minHeight / 被父级拉伸）时才可传 fillHeight，否则仍会塌陷。
   */
  fillHeight?: boolean;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  testID?: string;
  children: React.ReactNode;
}

export const GlassSurface: React.FC<GlassSurfaceProps> = ({
  theme,
  level = 2,
  radius = 20,
  selected = false,
  fillHeight = false,
  style,
  contentStyle,
  testID,
  children,
}) => {
  const uid = useId().replace(/:/g, '');
  const cornerOpacity =
    level === 1
      ? theme.lighting.l1CornerOpacity
      : level === 2
      ? theme.lighting.l2CornerOpacity
      : theme.lighting.l3CornerOpacity;

  // L1 静谧层直接用纯细边 + 干净玻璃底，不做渐变外框与角落光斑
  if (level === 1 && !selected) {
    return (
      <View
        testID={testID}
        style={[
          {
            borderRadius: radius,
            backgroundColor: theme.surface.l1,
            borderWidth: 1,
            borderColor: theme.border.subtle,
            overflow: 'hidden',
          },
          style,
          contentStyle,
        ]}
      >
        {children}
      </View>
    );
  }

  const borderColors: [string, string, string] = selected
    ? [theme.border.selected, theme.border.selected, theme.border.selected]
    : theme.border.specular;
  const borderWidth = selected ? 1.5 : 1;

  // 第二轮打磨 §二：外层 View 只承载阴影（不写 overflow:'hidden'，否则
  // iOS 会裁掉全部阴影）；内层 LinearGradient 做 1px 镜面描边
  //（135°，locations [0, 0.38, 1]，见 §五.2）；内容 View 负责
  // overflow:'hidden' 与底色，默认 width:'100%' 不加 flex:1。
  return (
    <View
      testID={testID}
      style={[{ borderRadius: radius }, level >= 2 && theme.shadow.card, style]}
    >
      <LinearGradient
        colors={borderColors}
        locations={[0, 0.38, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{
          borderRadius: radius,
          padding: borderWidth,
          // 首页功能卡鬼影：fillHeight 时描边层也 flex:1 撑满外层，
          // 否则内层 flex:1 在高度不确定的描边层里伸不开
          // （见上 fillHeight 注释）。
          ...(fillHeight ? { flex: 1 } : null),
        }}
      >
        <View
          style={[
            {
              width: '100%',
              ...(fillHeight ? { flex: 1 } : null),
              borderRadius: radius - borderWidth,
              backgroundColor: theme.surface.l2,
              overflow: 'hidden',
            },
            contentStyle,
          ]}
        >
          {/* L3 焦点卡片底层梯度 */}
          {level === 3 ? (
            <LinearGradient
              colors={theme.surface.l3Gradient}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
            />
          ) : null}

          {/* L2/L3 柔和左上单向微光（严格受 cornerOpacity 上限约束） */}
          {cornerOpacity > 0 ? (
            <Svg
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
              width="100%"
              height="100%"
            >
              <Defs>
                <RadialGradient id={`cg_${uid}`} cx="10%" cy="8%" rx="55%" ry="55%">
                  <Stop
                    offset="0%"
                    stopColor={theme.surface.cornerGlow}
                    stopOpacity={cornerOpacity}
                  />
                  <Stop
                    offset="100%"
                    stopColor={theme.surface.cornerGlow}
                    stopOpacity="0"
                  />
                </RadialGradient>
              </Defs>
              <Rect width="100%" height="100%" fill={`url(#cg_${uid})`} />
            </Svg>
          ) : null}

          {children}
        </View>
      </LinearGradient>
    </View>
  );
};
