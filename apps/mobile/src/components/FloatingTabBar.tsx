import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabBarProps } from 'expo-router/build/layouts/Tabs';

import { colors, fonts } from '../theme';

const tabMeta: Record<string, { label: string; icon: keyof typeof Ionicons.glyphMap }> = {
  index: { label: '首页', icon: 'home-outline' },
  explore: { label: '探索', icon: 'compass-outline' },
  messages: { label: '消息', icon: 'chatbubble-ellipses-outline' },
  profile: { label: '我的', icon: 'person-outline' },
};

export function FloatingTabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.positioner, { bottom: Math.max(insets.bottom + 8, 14) }]}>
      <View style={styles.tabBar}>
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
              <View style={[styles.iconWrap, focused && styles.iconWrapFocused]}>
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
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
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
  tab: {
    minWidth: 64,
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
