import { Ionicons } from '@expo/vector-icons';
import type { BottomTabBarProps } from 'expo-router/build/layouts/Tabs';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Reanimated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { assignSharedValue } from './keyboardSync';
import { GlassSurface } from './ui/GlassSurface';
import { fonts } from '../theme';
import { useTheme } from '../theme/ThemeContext';

const TAB_BAR_HORIZONTAL_PADDING = 10;
const PILL_WIDTH = 52;
const PILL_SPRING = { damping: 26, stiffness: 340, mass: 0.75 };

const tabMeta: Record<string, { label: string; icon: keyof typeof Ionicons.glyphMap }> = {
  index: { label: '首页', icon: 'home-outline' },
  explore: { label: '探索', icon: 'compass-outline' },
  messages: { label: '消息', icon: 'chatbubble-ellipses-outline' },
  profile: { label: '我的', icon: 'person-outline' },
};

export function FloatingTabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  // P5：L2 药丸磨砂玻璃。选中胶囊渐变用 theme.accent.tabActive
  //（第二轮打磨 §五.5：三段琥珀/蜂蜜渐变，中间段为两端内插；
  // 顶部 1px 暖白内高光 + theme.shadow.ctaBloom 暖金投影，见 slidingPill）。
  const { isDark, colors, theme } = useTheme();
  const [tabBarWidth, setTabBarWidth] = useState(0);
  const hasPositionedRef = useRef(false);
  const prevWidthRef = useRef(0);
  const pillX = useSharedValue(0);
  const routeCount = Math.max(1, state.routes.length);
  const horizontalBorder = Platform.OS === 'web' ? 0 : 2;
  const innerWidth = Math.max(
    0,
    tabBarWidth - horizontalBorder - TAB_BAR_HORIZONTAL_PADDING * 2,
  );
  const slotWidth = innerWidth / routeCount;
  const targetPillX =
    tabBarWidth > 0
      ? TAB_BAR_HORIZONTAL_PADDING +
        slotWidth * state.index +
        (slotWidth - PILL_WIDTH) / 2
      : 0;

  useEffect(() => {
    if (tabBarWidth <= 0) return;
    const widthChanged = Math.abs(tabBarWidth - prevWidthRef.current) > 0.5;
    if (widthChanged) {
      prevWidthRef.current = tabBarWidth;
    }
    if (process.env.JEST_WORKER_ID || !hasPositionedRef.current || widthChanged) {
      hasPositionedRef.current = true;
      assignSharedValue(pillX, targetPillX);
      return;
    }
    if (Platform.OS === 'web') {
      assignSharedValue(
        pillX,
        withTiming(targetPillX, {
          duration: 200,
          easing: Easing.out(Easing.cubic),
        }),
      );
      return;
    }
    assignSharedValue(pillX, withSpring(targetPillX, PILL_SPRING));
  }, [pillX, tabBarWidth, targetPillX]);

  const pillAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: pillX.value }],
  }));

  return (
    <View style={[styles.positioner, { bottom: Math.max(insets.bottom + 8, 14) }]}>
      <View
        onLayout={(event) => {
          const width = event.nativeEvent.layout.width;
          if (width > 0 && Math.abs(width - tabBarWidth) > 0.5) {
            setTabBarWidth(width);
          }
        }}
        style={[styles.tabBar]}
      >
        {/* P5：L2 药丸磨砂玻璃底层（GlassSurface：135° 镜面描边 + 左上单向
            微光 + surface.l2）。外层 View 保留布局与 onLayout 测宽，玻璃层
            仅作背景；旧的 tabBarGlass 渐变、双角光斑与 Web 描边遮罩已删除。
            注意：GlassSurface 本身无 Web backdrop blur，Web 端磨砂感
            较旧版弱一档（P2 已接受的取舍）。
            v4 票03 白线根因：此处 children 为 null 且未传 fillHeight 时，
            描边渐变层与内层都没有 flex/高度，整层玻璃塌成约 2px 镜面
            描边横线（深色顶部白线 / 浅色白条），药丸底色根本不渲染。
            absoluteFill 外层已有确定高度（68），正是 fillHeight 的适用
            前提：描边层与内层逐级 flex:1 撑满，radius 32/31 裁切。
            浅色容器底色按 v4 规格 rgba(255,250,244,0.86) 在应用面覆盖
            （themeTokens 现值不改）；深色沿用 surface.l2。 */}
        <GlassSurface
          theme={theme}
          level={2}
          radius={32}
          fillHeight
          style={StyleSheet.absoluteFill}
          contentStyle={
            isDark ? undefined : { backgroundColor: 'rgba(255, 250, 244, 0.86)' }
          }
        >
          {null}
        </GlassSurface>
        {tabBarWidth > 0 ? (
          <Reanimated.View
            pointerEvents="none"
            style={[
              styles.slidingPill,
              // 投影载体给中间段实色底，Android elevation / iOS 阴影
              // 才有圆角胶囊轮廓可投（渐变在内层裁切层里）。
              { backgroundColor: theme.accent.tabActive[1] },
              theme.shadow.ctaBloom,
              pillAnimatedStyle,
            ]}
          >
            {/* v4 票03：裁切与投影分层。投影载体（外层）不能带
                overflow:'hidden'，否则 iOS 会把暖金投影整层裁掉；
                渐变与高光放进内层 radius 16 裁切层。 */}
            <View style={styles.slidingPillClip}>
              <LinearGradient
                // 第二轮打磨 §五.5：三段琥珀/蜂蜜渐变（theme.accent.tabActive；
                // v4 深 #DDB579→#DBB071、浅 #F9D18E→#FADCA9）
                colors={theme.accent.tabActive}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={StyleSheet.absoluteFill}
              />
              {/* 第二轮打磨 §五.5：选中胶囊顶部 1px 极细暖白内高光。 */}
              <View pointerEvents="none" style={styles.tabPillTopHighlight} />
            </View>
          </Reanimated.View>
        ) : null}
        {state.routes.map((route, index) => {
          const focused = state.index === index;
          const meta = tabMeta[route.name] ?? { label: route.name, icon: 'ellipse-outline' };
          const onPress = () => {
            const event = emitter.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!focused && !event.defaultPrevented) {
              navigateToTab(route.key);
            }
          };

          return (
            <Pressable
              key={route.key}
              accessibilityRole="button"
              accessibilityLabel={meta.label}
              accessibilityState={focused ? { selected: true } : {}}
              onPress={onPress}
              style={({ pressed }) => [styles.tab, pressed && styles.pressed]}
            >
              <View
                style={[
                  styles.iconWrap,
                  focused && tabBarWidth === 0 && { backgroundColor: theme.accent.tabActive[0] },
                  focused && styles.iconWrapScaleFocused,
                ]}
              >
                <Ionicons
                  name={meta.icon}
                  size={20}
                  color={focused ? theme.text.onTabActive : colors.inkSoft}
                />
              </View>
              <Text
                style={[
                  styles.label,
                  {
                    color: focused
                      ? isDark
                        ? colors.amberAccentText
                        : colors.ink
                      : colors.inkSoft,
                  },
                ]}
              >
                {meta.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  positioner: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
  },
  tabBar: {
    width: '100%',
    maxWidth: 408,
    height: 68,
    borderRadius: 32,
    overflow: 'visible',
    paddingHorizontal: TAB_BAR_HORIZONTAL_PADDING,
    flexDirection: 'row',
    alignItems: 'center',
    // P5：阴影与描边改由内层 GlassSurface（theme.shadow.card + 镜面描边）提供。
  },
  slidingPill: {
    position: 'absolute',
    left: 0,
    top: 8,
    width: PILL_WIDTH,
    height: 32,
    borderRadius: 16,
    // 第二轮打磨 §五.5：暖金 Bloom 投影以 theme.shadow.ctaBloom 为准（行内样式）。
    // v4 票03：此处绝不能加 overflow:'hidden'（会裁掉投影），裁切见下。
  },
  slidingPillClip: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 16,
    overflow: 'hidden',
  },
  // 第二轮打磨 §五.5：选中胶囊顶部 1px 暖白内高光。
  tabPillTopHighlight: {
    position: 'absolute',
    top: 0,
    left: 8,
    right: 8,
    height: 1,
    borderRadius: 1,
    backgroundColor: 'rgba(255, 250, 232, 0.6)',
  },
  tab: {
    flex: 1,
    minHeight: 54,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  iconWrap: {
    width: PILL_WIDTH,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  iconWrapScaleFocused: {
    transform: [{ scale: 1.04 }],
  },
  label: {
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.74,
  },
});
