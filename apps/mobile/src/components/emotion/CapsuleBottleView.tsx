import { useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  bottleColorForState,
  bottleHeightForDuration,
  bottleStateFor,
  formatCapsuleDuration,
  type CapsuleBottle,
} from './capsuleSea';

interface CapsuleBottleViewProps {
  bottle: CapsuleBottle;
  isDark: boolean;
  /** 海面层漂浮（±3px / 4s）；浅滩层完全静止。 */
  floating?: boolean;
  /** 浅滩层整体缩小 15%。 */
  scale?: number;
  onPress: (bottle: CapsuleBottle) => void;
}

/**
 * 漂流瓶（timemate_ui.md §七）：
 * 瓶身高度按时长编码（28/36/44px），瓶色按状态，带发光光晕与倒影。
 * 海面层 ±3px / 4s 上下浮动（Jest 环境下不启动动画，保持静态可测）。
 */
export function CapsuleBottleView({
  bottle,
  isDark,
  floating = false,
  scale = 1,
  onPress,
}: CapsuleBottleViewProps) {
  const state = bottleStateFor(bottle);
  const color = bottleColorForState(state, isDark);
  const height = bottleHeightForDuration(bottle.durationSeconds);
  const [float] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!floating || process.env.JEST_WORKER_ID) return undefined;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(float, { toValue: -3, duration: 2000, useNativeDriver: true }),
        Animated.timing(float, { toValue: 3, duration: 2000, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [floating, float]);

  const stateLabel =
    state === 'unopened'
      ? '未拆封'
      : state === 'opened'
        ? '已拆封未听'
        : state === 'listened'
          ? '已听'
          : '已归档';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${bottle.senderName}的情感胶囊，${bottle.durationSeconds}秒，${stateLabel}`}
      onPress={() => onPress(bottle)}
      style={({ pressed }) => [styles.touch, pressed && styles.pressed]}
    >
      <Animated.View
        style={[
          styles.bottleWrap,
          { transform: [{ translateY: float }, { scale }] },
        ]}
      >
        {/* 发光光晕 */}
        <View
          pointerEvents="none"
          style={[
            styles.halo,
            { backgroundColor: color, shadowColor: color, width: height + 26, height: height + 26 },
          ]}
        />
        {/* 瓶颈 + 软木塞 */}
        <View style={[styles.neck, { backgroundColor: color }]} />
        <View style={styles.cork} />
        {/* 瓶身 */}
        <View
          style={[
            styles.body,
            {
              width: 24,
              height,
              backgroundColor: color,
              borderColor: isDark ? 'rgba(255,255,255,0.35)' : '#FFFFFF',
              shadowColor: color,
            },
          ]}
        >
          <View style={styles.highlight} />
          <View style={[styles.core, { backgroundColor: isDark ? 'rgba(255,236,200,0.85)' : '#FFFFFF' }]} />
        </View>
        <Text style={[styles.duration, { color: isDark ? 'rgba(255,226,180,0.9)' : '#8A5A2B' }]}>
          {formatCapsuleDuration(bottle.durationSeconds)}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  touch: {
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  pressed: {
    opacity: 0.8,
    transform: [{ scale: 0.96 }],
  },
  bottleWrap: {
    alignItems: 'center',
    position: 'relative',
  },
  halo: {
    position: 'absolute',
    top: -8,
    borderRadius: 999,
    opacity: 0.28,
    shadowOpacity: 0.9,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
    elevation: 6,
  },
  neck: {
    width: 10,
    height: 6,
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
    opacity: 0.9,
    zIndex: 1,
  },
  cork: {
    width: 12,
    height: 5,
    borderRadius: 2,
    backgroundColor: '#B98A4E',
    marginTop: -2,
    zIndex: 2,
  },
  body: {
    borderRadius: 11,
    borderWidth: 1,
    marginTop: -1,
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.92,
    shadowOpacity: 0.7,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
    elevation: 5,
  },
  highlight: {
    position: 'absolute',
    left: 4,
    top: 5,
    bottom: 5,
    width: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.55)',
  },
  core: {
    width: 6,
    height: 6,
    borderRadius: 3,
    opacity: 0.9,
  },
  duration: {
    marginTop: 5,
    fontSize: 10,
    fontWeight: '700',
  },
});
