import { Ionicons } from '@expo/vector-icons';
import type { BottomTabBarProps } from 'expo-router/build/layouts/Tabs';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import Reanimated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { assignSharedValue } from './keyboardSync';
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
  const { isDark, colors, gradients } = useTheme();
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
        style={[
          styles.tabBar,
          Platform.OS === 'web'
            ? ({
                backdropFilter: 'blur(28px) saturate(140%)',
                WebkitBackdropFilter: 'blur(28px) saturate(140%)',
                boxShadow: isDark
                  ? '-8px 6px 32px rgba(245, 178, 84, 0.26), 0 0 26px rgba(245, 176, 82, 0.18), 0 14px 32px rgba(0, 0, 0, 0.44)'
                  : '0 12px 28px rgba(120, 83, 43, 0.14)',
              } as unknown as ViewStyle)
            : {
                borderWidth: 1,
                borderColor: colors.glassBorder,
                shadowColor: isDark ? '#F5B052' : '#78532B',
                shadowOpacity: isDark ? 0.32 : 0.12,
              },
        ]}
      >
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, styles.tabBarClip]}
        >
          <LinearGradient
            colors={gradients.tabBarGlass}
            style={StyleSheet.absoluteFill}
          />
          {Platform.OS === 'web' && isDark ? (
            <>
              <View
                style={[
                  styles.tabCornerGlowLeft,
                  {
                    mixBlendMode: 'screen',
                    backgroundImage:
                      'radial-gradient(circle at 0% 0%, rgba(255, 194, 96, 0.28) 0%, transparent 70%)',
                  } as unknown as ViewStyle,
                ]}
              />
              <View
                style={[
                  styles.tabCornerGlowRight,
                  {
                    mixBlendMode: 'screen',
                    backgroundImage:
                      'radial-gradient(circle at 100% 100%, rgba(255, 194, 96, 0.26) 0%, transparent 70%)',
                  } as unknown as ViewStyle,
                ]}
              />
            </>
          ) : null}
        </View>
        {Platform.OS === 'web' ? (
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              {
                borderRadius: 32,
                padding: 1,
                backgroundImage: isDark
                  ? 'linear-gradient(135deg, rgba(255, 224, 160, 0.78) 0%, rgba(235, 178, 104, 0.20) 28%, rgba(235, 178, 104, 0.14) 68%, rgba(255, 204, 118, 0.58) 100%)'
                  : 'linear-gradient(135deg, rgba(255, 255, 255, 0.96) 0%, rgba(237, 224, 206, 0.45) 30%, rgba(237, 224, 206, 0.35) 70%, rgba(255, 246, 232, 0.85) 100%)',
                WebkitMask:
                  'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
                WebkitMaskComposite: 'xor',
                maskComposite: 'exclude',
              } as unknown as ViewStyle,
            ]}
          />
        ) : null}
        {tabBarWidth > 0 ? (
          <Reanimated.View
            pointerEvents="none"
            style={[
              styles.slidingPill,
              Platform.OS === 'web' && isDark
                ? ({
                    boxShadow: '0 0 20px 3px rgba(248, 190, 96, 0.58)',
                  } as unknown as ViewStyle)
                : undefined,
              pillAnimatedStyle,
            ]}
          >
            <LinearGradient
              colors={gradients.tabPill}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={StyleSheet.absoluteFill}
            />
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
                  focused && tabBarWidth === 0 && { backgroundColor: colors.amber },
                  focused && styles.iconWrapScaleFocused,
                ]}
              >
                <Ionicons
                  name={meta.icon}
                  size={20}
                  color={
                    focused
                      ? isDark
                        ? '#FFF8EE'
                        : colors.amberOn
                      : colors.inkSoft
                  }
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
    shadowOffset: { width: 0, height: 14 },
    shadowRadius: 24,
    elevation: 10,
  },
  tabBarClip: {
    borderRadius: 32,
    overflow: 'hidden',
  },
  tabCornerGlowLeft: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 110,
    height: 68,
  },
  tabCornerGlowRight: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 110,
    height: 68,
  },
  slidingPill: {
    position: 'absolute',
    left: 0,
    top: 8,
    width: PILL_WIDTH,
    height: 32,
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: '#DDA15E',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.4,
    shadowRadius: 10,
    elevation: 4,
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
