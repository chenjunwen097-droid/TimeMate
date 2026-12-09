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

  return (
    <LinearGradient
      testID={testID}
      colors={borderColors}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[
        { borderRadius: radius, padding: selected ? 1.5 : 1 },
        level >= 2 && theme.shadow.card,
        style,
      ]}
    >
      <View
        style={[
          {
            flex: 1,
            borderRadius: radius - (selected ? 1.5 : 1),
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
  );
};
