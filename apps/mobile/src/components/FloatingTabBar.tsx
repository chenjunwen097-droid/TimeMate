import { Ionicons } from '@expo/vector-icons';
import type { BottomTabBarProps } from 'expo-router/build/layouts/Tabs';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Reanimated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { assignSharedValue } from './keyboardSync';
import { colors, fonts } from '../theme';

const TAB_BAR_HORIZONTAL_PADDING = 10;
const PILL_WIDTH = 44;
const PILL_SPRING = { damping: 22, stiffness: 260, mass: 0.8 };

const tabMeta: Record<string, { label: string; icon: keyof typeof Ionicons.glyphMap }> = {
  index: { label: '首页', icon: 'home-outline' },
  explore: { label: '探索', icon: 'compass-outline' },
  messages: { label: '消息', icon: 'chatbubble-ellipses-outline' },
  profile: { label: '我的', icon: 'person-outline' },
};

export function FloatingTabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const [tabBarWidth, setTabBarWidth] = useState(0);
  const pillX = useSharedValue(0);
  const routeCount = Math.max(1, state.routes.length);
  const innerWidth = Math.max(0, tabBarWidth - TAB_BAR_HORIZONTAL_PADDING * 2);
  const slotWidth = innerWidth / routeCount;
  const targetPillX =
    tabBarWidth > 0
      ? TAB_BAR_HORIZONTAL_PADDING +
        slotWidth * state.index +
        (slotWidth - PILL_WIDTH) / 2
      : 0;

  useEffect(() => {
    if (tabBarWidth <= 0) return;
    if (process.env.JEST_WORKER_ID) {
      assignSharedValue(pillX, targetPillX);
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
            const nextInner = Math.max(0, width - TAB_BAR_HORIZONTAL_PADDING * 2);
            const nextSlot = nextInner / routeCount;
            assignSharedValue(
              pillX,
              TAB_BAR_HORIZONTAL_PADDING +
                nextSlot * state.index +
                (nextSlot - PILL_WIDTH) / 2,
            );
          }
        }}
        style={styles.tabBar}
      >
        {tabBarWidth > 0 ? (
          <Reanimated.View
            pointerEvents="none"
            style={[styles.slidingPill, pillAnimatedStyle]}
          />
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
                  focused && tabBarWidth === 0 && styles.iconWrapFocused,
                  focused && styles.iconWrapScaleFocused,
                ]}
              >
                <Ionicons
                  name={meta.icon}
                  size={20}
                  color={focused ? colors.amberOn : colors.inkSoft}
                />
              </View>
              <Text style={[styles.label, focused && styles.labelFocused]}>{meta.label}</Text>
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
    borderRadius: 22,
    paddingHorizontal: TAB_BAR_HORIZONTAL_PADDING,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(28, 23, 19, 0.86)',
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassHighlight,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.42,
    shadowRadius: 24,
    elevation: 10,
  },
  slidingPill: {
    position: 'absolute',
    left: 0,
    top: 10,
    width: PILL_WIDTH,
    height: 28,
    borderRadius: 11,
    backgroundColor: colors.amber,
  },
  tab: {
    flex: 1,
    minHeight: 54,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  iconWrap: {
    width: 44,
    height: 28,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  iconWrapFocused: {
    backgroundColor: colors.amber,
    borderRadius: 11,
  },
  iconWrapScaleFocused: {
    transform: [{ scale: 1.04 }],
  },
  label: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '600',
  },
  labelFocused: {
    color: colors.amberBright,
  },
  pressed: {
    opacity: 0.74,
  },
});
