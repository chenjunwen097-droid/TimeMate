import { LinearGradient } from 'expo-linear-gradient';
import { type PropsWithChildren, type ReactNode } from 'react';
import {
  Platform,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { SoftRadialGlow } from '@/components/LivingAmberGlow';
import { GlassSurface } from '@/components/ui/GlassSurface';
import type { GlassLevel } from '@/theme/themeTokens';
import { useTheme } from '@/theme/ThemeContext';

export type GlassVariant = 'primary' | 'secondary' | 'tile' | 'floating';

export const GLASS_RADIUS: Record<GlassVariant, number> = {
  primary: 28,
  secondary: 24,
  tile: 24,
  floating: 32,
};

const WEB_BLUR: Record<GlassVariant, string> = {
  primary: 'blur(24px) saturate(135%)',
  secondary: 'blur(18px) saturate(120%)',
  tile: 'blur(16px) saturate(125%)',
  floating: 'blur(28px) saturate(140%)',
};

/**
 * P4 修复：GlassSurface 外层是 1px 镜面描边（LinearGradient + padding: 1），
 * 若把调用方整个 style 原样传给外层，style 里的 padding 会把描边顶成
 * 12px 厚的金框，gap / flexDirection 也会失效（B 组在 messages/profile
 * 用临时 jest 渲染验证过）。因此委托时把 style 拆成两份：布局类留给
 * 外层，内容排版类交给 GlassSurface 的 contentStyle（内层 View）。
 * 背景/边框/圆角由 GlassSurface 统一管，调用方传了也丢弃。
 */
const CONTENT_STYLE_KEYS = new Set([
  'padding',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'paddingHorizontal',
  'paddingVertical',
  'gap',
  'columnGap',
  'rowGap',
  'flexDirection',
  'flexWrap',
  'alignItems',
  'justifyContent',
  'alignContent',
]);

const DROPPED_STYLE_KEYS = new Set([
  'backgroundColor',
  'borderWidth',
  'borderTopWidth',
  'borderRightWidth',
  'borderBottomWidth',
  'borderLeftWidth',
  'borderColor',
  'borderTopColor',
  'borderRightColor',
  'borderBottomColor',
  'borderLeftColor',
  'borderRadius',
  'overflow',
]);

function splitGlassStyle(style: StyleProp<ViewStyle>): {
  outerStyle?: ViewStyle;
  contentStyle?: ViewStyle;
} {
  const flat = StyleSheet.flatten(style);
  if (!flat) return {};
  const outerStyle: ViewStyle = {};
  const contentStyle: ViewStyle = {};
  for (const [key, value] of Object.entries(flat)) {
    if (DROPPED_STYLE_KEYS.has(key)) continue;
    if (CONTENT_STYLE_KEYS.has(key)) {
      (contentStyle as Record<string, unknown>)[key] = value;
    } else {
      (outerStyle as Record<string, unknown>)[key] = value;
    }
  }
  return {
    outerStyle: Object.keys(outerStyle).length > 0 ? outerStyle : undefined,
    contentStyle: Object.keys(contentStyle).length > 0 ? contentStyle : undefined,
  };
}

export interface GlassCardProps extends PropsWithChildren {
  variant?: GlassVariant;
  showCornerGlow?: boolean;
  /**
   * P2 分级光效（ui.md §2）：1=静谧阅读层（零角落光斑）、2=标准交互层
   * （仅左上微光）、3=视觉焦点层。设置后走 GlassSurface 的规范实现，
   * 不设置时保持旧渲染路径不变，112 处现有调用零回归。
   */
  level?: GlassLevel;
  innerOverlay?: ReactNode;
  /**
   * 第二轮打磨 §二：透传给 GlassSurface；为 true 时内层内容 View 才加
   * flex:1（撑满父级高度），默认不加，避免 L2/L3 卡片塌陷。
   */
  fillHeight?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Four-tier Warm Amber Glow frosted glass container with continuous
 * diagonal-corner gradient borders and luminous inner + outer amber glow.
 */
export function GlassCard({
  variant = 'secondary',
  showCornerGlow = true,
  level,
  innerOverlay,
  fillHeight = false,
  style,
  testID,
  children,
}: GlassCardProps) {
  const { isDark, gradients, theme } = useTheme();
  const borderRadius = GLASS_RADIUS[variant];

  if (level !== undefined) {
    const { outerStyle, contentStyle } = splitGlassStyle(style);
    return (
      <GlassSurface
        theme={theme}
        level={level}
        radius={borderRadius}
        fillHeight={fillHeight}
        style={outerStyle}
        contentStyle={contentStyle}
        testID={testID}
      >
        {innerOverlay}
        {children}
      </GlassSurface>
    );
  }

  const gradientColors =
    variant === 'primary'
      ? gradients.heroGlass
      : variant === 'secondary'
        ? gradients.statusGlass
        : variant === 'tile'
          ? gradients.cardGlass
          : gradients.tabBarGlass;

  const webGlassStyle: ViewStyle | undefined =
    Platform.OS === 'web'
      ? ({
          backdropFilter: WEB_BLUR[variant],
          WebkitBackdropFilter: WEB_BLUR[variant],
          boxShadow: isDark
            ? variant === 'primary'
              ? '0 0 38px rgba(245, 178, 78, 0.24), 0 0 14px rgba(255, 198, 102, 0.14), 0 12px 34px rgba(0, 0, 0, 0.42)'
              : variant === 'floating'
                ? '0 0 34px rgba(245, 178, 78, 0.24), 0 14px 32px rgba(0, 0, 0, 0.44)'
                : '0 0 32px rgba(245, 178, 78, 0.22), 0 0 12px rgba(255, 198, 102, 0.12), 0 8px 24px rgba(0, 0, 0, 0.34)'
            : variant === 'primary'
              ? '0 8px 30px rgba(120, 83, 43, 0.10)'
              : variant === 'floating'
                ? '0 12px 28px rgba(120, 83, 43, 0.14)'
                : '0 5px 18px rgba(120, 83, 43, 0.08)',
        } as unknown as ViewStyle)
      : undefined;

  const webBorderMaskStyle: ViewStyle | undefined =
    Platform.OS === 'web'
      ? ({
          borderRadius,
          padding: 1,
          backgroundImage: isDark
            ? 'linear-gradient(135deg, rgba(255, 224, 160, 0.85) 0%, rgba(235, 178, 104, 0.22) 26%, rgba(235, 178, 104, 0.14) 68%, rgba(255, 206, 122, 0.68) 100%)'
            : 'linear-gradient(135deg, rgba(255, 255, 255, 0.96) 0%, rgba(237, 224, 206, 0.45) 30%, rgba(237, 224, 206, 0.35) 70%, rgba(255, 246, 232, 0.85) 100%)',
          WebkitMask:
            'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
          WebkitMaskComposite: 'xor',
          maskComposite: 'exclude',
        } as unknown as ViewStyle)
      : undefined;

  const cornerGlows = showCornerGlow ? (
    Platform.OS === 'web' ? (
      <>
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              mixBlendMode: isDark ? 'screen' : 'normal',
              backgroundImage: isDark
                ? 'radial-gradient(115px 82px at 0% 0%, rgba(255, 194, 96, 0.30) 0%, rgba(242, 168, 68, 0.10) 45%, transparent 100%)'
                : 'radial-gradient(115px 82px at 0% 0%, rgba(255, 255, 255, 0.42) 0%, rgba(255, 246, 238, 0.14) 50%, transparent 100%)',
            } as unknown as ViewStyle,
          ]}
        />
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              mixBlendMode: isDark ? 'screen' : 'normal',
              backgroundImage: isDark
                ? 'radial-gradient(115px 82px at 100% 100%, rgba(255, 194, 96, 0.28) 0%, rgba(242, 168, 68, 0.09) 45%, transparent 100%)'
                : 'radial-gradient(115px 82px at 100% 100%, rgba(255, 240, 224, 0.36) 0%, rgba(250, 218, 208, 0.12) 50%, transparent 100%)',
            } as unknown as ViewStyle,
          ]}
        />
      </>
    ) : (
      <>
        <SoftRadialGlow
          size={110}
          color={isDark ? 'rgba(255, 194, 96, 0.22)' : 'rgba(255, 255, 255, 0.32)'}
          midColor={isDark ? 'rgba(242, 168, 68, 0.08)' : 'rgba(255, 246, 238, 0.12)'}
          minOpacity={0.65}
          maxOpacity={0.85}
          durationMs={5000}
          style={styles.nativeCornerTopLeft}
        />
        <SoftRadialGlow
          size={110}
          color={isDark ? 'rgba(255, 194, 96, 0.20)' : 'rgba(255, 240, 224, 0.28)'}
          midColor={isDark ? 'rgba(242, 168, 68, 0.07)' : 'rgba(250, 218, 208, 0.10)'}
          minOpacity={0.65}
          maxOpacity={0.85}
          durationMs={5400}
          style={styles.nativeCornerBottomRight}
        />
      </>
    )
  ) : null;

  if (Platform.OS !== 'web') {
    const rimHighlight = isDark
      ? 'rgba(255, 224, 160, 0.56)'
      : 'rgba(255, 255, 255, 0.94)';
    const rimMuted = isDark
      ? 'rgba(235, 178, 104, 0.24)'
      : 'rgba(222, 198, 172, 0.58)';

    return (
      <View
        testID={testID}
        style={[
          styles.nativeCard,
          {
            borderRadius,
            borderTopColor: rimHighlight,
            borderLeftColor: rimHighlight,
            borderRightColor: rimMuted,
            borderBottomColor: rimMuted,
          },
          style,
        ]}
      >
        <LinearGradient
          pointerEvents="none"
          colors={gradientColors}
          style={StyleSheet.absoluteFill}
        />
        {cornerGlows}
        {innerOverlay}
        {children}
      </View>
    );
  }

  return (
    <View
      testID={testID}
      style={[
        styles.baseOuter,
        { borderRadius },
        webGlassStyle,
        style,
      ]}
    >
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { borderRadius, overflow: 'hidden' }]}
      >
        <LinearGradient
          pointerEvents="none"
          colors={gradientColors}
          style={StyleSheet.absoluteFill}
        />
        {cornerGlows}
        {innerOverlay}
      </View>
      {children}
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, webBorderMaskStyle]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  baseOuter: {
    overflow: 'visible',
  },
  nativeCard: {
    overflow: 'hidden',
    borderWidth: 1,
  },
  nativeCornerTopLeft: {
    position: 'absolute',
    top: -45,
    left: -45,
  },
  nativeCornerBottomRight: {
    position: 'absolute',
    bottom: -45,
    right: -45,
  },
});
