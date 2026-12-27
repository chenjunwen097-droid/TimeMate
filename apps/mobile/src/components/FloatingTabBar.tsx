import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Compass, Home, MessageCircle, User, type LucideIcon } from 'lucide-react-native';
import { useTabBarLayout } from './useTabBarLayout';
import { useReducedMotion } from 'react-native-reanimated';
import { useThemeMode, useThemeTokens } from '../theme';
import { PEARL_GLOW_TOKENS } from '../theme/tokens';
import { warmGlass } from '../theme/warmGlass';
import { GlassSurface } from './GlassSurface';
import { PearlReflections } from './PearlReflections';

const TAB_ICONS: Record<string, LucideIcon> = {
  index: Home,
  explore: Compass,
  messages: MessageCircle,
  profile: User,
};

export interface FloatingTabRoute {
  key: string;
  name: string;
}

export interface FloatingTabBarProps {
  state: {
    index: number;
    routes: FloatingTabRoute[];
  };
  descriptors: Record<
    string,
    {
      options: {
        title?: string;
        tabBarLabel?: unknown;
      };
    }
  >;
  navigation?: {
    emit: (event: {
      type: 'tabPress';
      target: string;
      canPreventDefault: boolean;
    }) => { defaultPrevented: boolean };
    navigate: (name: string) => void;
  };
  emitter?: {
    emit: (event: {
      type: 'tabPress';
      target: string;
      canPreventDefault: true;
    }) => { defaultPrevented: boolean };
  };
  navigateToTab?: (routeKey: string) => void;
}

/**
 * Floating four-tab glass bar. Keep touch targets full height even when
 * the selected background surrounds just the icon.
 */
export function FloatingTabBar({
  state,
  descriptors,
  navigation,
  emitter,
  navigateToTab,
}: FloatingTabBarProps) {
  const mode = useThemeMode();
  const isDark = mode === 'dark';
  const tokens = useThemeTokens(mode);
  const { barHeight, bottom } = useTabBarLayout(mode);
  const reduceMotion = useReducedMotion();
  const [barWidth, setBarWidth] = useState(0);
  const translateX = useRef(new Animated.Value(0)).current;

  const routeCount = Math.max(1, state.routes.length);
  // The measured row already excludes the glass edge and inner padding.
  const tabWidth = barWidth > 0 ? barWidth / routeCount : 0;

  useEffect(() => {
    if (tabWidth <= 0) {
      return;
    }
    const toValue = state.index * tabWidth;
    if (reduceMotion) {
      translateX.setValue(toValue);
      return;
    }
    const slide = Animated.spring(translateX, {
      toValue,
      useNativeDriver: Platform.OS !== 'web',
      damping: 18,
      stiffness: 220,
      mass: 0.9,
    });
    slide.start();
    return () => slide.stop();
  }, [state.index, tabWidth, translateX, reduceMotion]);

  const handleLayout = (event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent.layout.width;
    if (nextWidth !== barWidth) {
      setBarWidth(nextWidth);
    }
  };

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.wrapper,
        {
          bottom,
          left: isDark ? 16 : 14,
          right: isDark ? 16 : 14,
        },
      ]}
    >
      <GlassSurface
        level={isDark ? 'L3' : 'L2'}
        borderRadius={barHeight / 2}
        hasExplicitHeight
        fillGradient={
          mode === 'light' ? PEARL_GLOW_TOKENS.homeGlass.nav : undefined
        }
        style={[styles.pillOuter, isDark && styles.warmFloating, { height: barHeight }]}
        contentStyle={[styles.pillContent, !isDark && styles.lightContent]}
      >
        <View accessibilityRole="tablist" style={styles.row} onLayout={handleLayout}>
          {tabWidth > 0 ? (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.activePillWrap,
                !isDark && styles.lightPillWrap,
                {
                  width: tabWidth,
                  transform: [{ translateX }],
                },
              ]}
            >
              <LinearGradient
                colors={!isDark && state.index >= 2 ? PEARL_GLOW_TOKENS.tabHoney : tokens.tabBarActiveGradient}
                start={{ x: 0, y: 0 }}
                end={{ x: 0, y: 1 }}
                style={isDark ? styles.warmActivePill : styles.lightActivePill}
              >
                <PearlReflections mode={mode} radius={16} kind="control" />
              </LinearGradient>
            </Animated.View>
          ) : null}
          {state.routes.map((route, index) => {
            const focused = state.index === index;
            const descriptor = descriptors[route.key];
            const rawLabel = descriptor?.options.tabBarLabel ?? descriptor?.options.title ?? route.name;
            const label = typeof rawLabel === 'string' ? rawLabel : route.name;

            const onPress = () => {
              const event = navigation
                ? navigation.emit({
                    type: 'tabPress',
                    target: route.key,
                    canPreventDefault: true,
                  })
                : emitter?.emit({
                    type: 'tabPress',
                    target: route.key,
                    canPreventDefault: true,
                  });
              if (!focused && !event?.defaultPrevented) {
                if (navigateToTab) {
                  navigateToTab(route.key);
                } else {
                  navigation?.navigate(route.name);
                }
              }
            };

            const Icon = TAB_ICONS[route.name] ?? Home;
            const labelTint = focused ? (isDark ? tokens.textPrimary : tokens.textAccent) : tokens.textSecondary;
            const iconTint = isDark ? (focused ? tokens.ctaText : warmGlass.color.icon) : labelTint;
            return (
              <Pressable
                key={route.key}
                accessibilityRole="tab"
                aria-selected={focused}
                accessibilityState={{ selected: focused }}
                onPress={onPress}
                style={styles.tabItem}
              >
                <View style={[styles.iconSlot, !isDark && styles.lightIconSlot]}>
                  {isDark && focused && tabWidth === 0 && (
                    <LinearGradient colors={tokens.tabBarActiveGradient} style={[StyleSheet.absoluteFill, styles.warmActivePill]} />
                  )}
                  <Icon size={isDark ? 24 : 20} color={iconTint} strokeWidth={focused ? 2.2 : 1.8} />
                </View>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.tabLabel,
                    {
                      color: labelTint,
                      fontWeight: focused ? '600' : '500',
                    },
                  ]}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </GlassSurface>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    alignItems: 'center',
  },
  pillOuter: {
    width: '100%',
    maxWidth: 408,
  },
  warmFloating: {
    boxShadow: '0 8px 24px rgba(16,6,5,0.36), 0 2px 6px rgba(18,9,7,0.18)',
  },
  pillContent: {
    padding: 8,
    justifyContent: 'center',
  },
  lightContent: {
    paddingHorizontal: 6,
    paddingVertical: 6,
  },
  lightPillWrap: {
    top: 2,
  },
  lightActivePill: {
    width: 54,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.84)',
    boxShadow: 'inset 0 1px 5px #FFFFFF, 0 2px 5px rgba(212,133,65,0.16)',
  },
  lightIconSlot: {
    width: 54,
    height: 32,
  },
  row: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  activePillWrap: {
    position: 'absolute',
    top: 1,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  warmActivePill: {
    width: 48,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: 'rgba(255,228,206,0.80)',
    boxShadow: 'inset 0 1px 3px rgba(255,244,233,0.56), 0 3px 10px rgba(240,173,77,0.16)',
  },
  tabItem: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  iconSlot: {
    width: 48,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabLabel: {
    fontSize: 11,
    lineHeight: 16,
    letterSpacing: 0.2,
  },
});
