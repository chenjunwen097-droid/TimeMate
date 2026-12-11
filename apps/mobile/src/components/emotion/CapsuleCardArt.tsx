import { Image, Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import Reanimated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useEffect } from 'react';

import {
  capsuleHeightForDuration,
  capsuleVisualStateFor,
  type CapsuleEntry,
} from './capsule';

// 卡片左侧胶囊体：首页/封存同款发光胶囊资产，透明底 normal 渲染。
const ARTIFACT_CAPSULE_DARK = require('../../../assets/home/artifact-capsule-dark.png');
const ARTIFACT_CAPSULE_LIGHT = require('../../../assets/home/artifact-capsule-light.png');
const AMBER_GLOW_SOFT = require('../../../assets/home/amber-glow-soft.png');

/** 资产为方形透明底、胶囊居中留白，1.9 倍后约 53/68/84dp。 */
export function capsuleCardArtSize(durationSeconds: number): number {
  return Math.round(capsuleHeightForDuration(durationSeconds) * 1.9);
}

interface CapsuleCardArtProps {
  entry: CapsuleEntry;
  isDark: boolean;
  /** 当前时刻（超72h静候判定）。 */
  nowMs: number;
  /** 呼吸错峰延迟（ms），列表内不齐步。 */
  delayMs?: number;
}

/**
 * 胶囊卡片体（capsule-mailbox-v7，CapsuleBottleView 瘦身）：
 * 大小按语音时长编码，颜色统一暖琥珀；未拆亮核呼吸光晕
 * （超72h静候变慢偏珊瑚），已拆余烬火星不熄死。
 * 无推近/倒影/浮动——管理页卡片只负责发光与状态。
 */
export function CapsuleCardArt({ entry, isDark, nowMs, delayMs = 0 }: CapsuleCardArtProps) {
  const size = capsuleCardArtSize(entry.durationSeconds);
  const visual = capsuleVisualStateFor(entry, nowMs);
  const progress = useSharedValue(0.5);

  useEffect(() => {
    if (!visual.glowing || visual.breathPeriodMs <= 0 || process.env.JEST_WORKER_ID) {
      progress.value = 0.5;
      return undefined;
    }
    progress.value = 0;
    progress.value = withDelay(
      delayMs,
      withRepeat(
        withTiming(1, {
          duration: visual.breathPeriodMs / 2,
          easing: Easing.inOut(Easing.cubic),
        }),
        -1,
        true,
      ),
    );
    return undefined;
  }, [visual.glowing, visual.breathPeriodMs, delayMs, progress]);

  const glowStyle = useAnimatedStyle(() => ({
    opacity: 0.32 + 0.4 * progress.value,
    transform: [{ scale: 0.88 + 0.24 * progress.value }],
  }));

  const glowSize = Math.round(size * 1.55);
  const webGlowStyle =
    Platform.OS === 'web'
      ? ({
          backgroundImage: visual.overdue
            ? 'radial-gradient(circle, rgba(242,155,114,0.85) 0%, rgba(242,140,100,0.35) 42%, transparent 72%)'
            : 'radial-gradient(circle, rgba(255,184,100,0.85) 0%, rgba(255,170,80,0.35) 42%, transparent 72%)',
          filter: 'blur(6px)',
        } as unknown as ViewStyle)
      : undefined;

  return (
    <View style={[styles.wrap, { width: size, height: size }]}>
      {visual.glowing ? (
        <Reanimated.View
          pointerEvents="none"
          testID="capsule-glow"
          style={[
            styles.glow,
            webGlowStyle,
            glowStyle,
            {
              width: glowSize,
              height: glowSize,
              borderRadius: glowSize / 2,
              top: size / 2 - glowSize / 2,
              marginLeft: -glowSize / 2,
            },
          ]}
        >
          {Platform.OS !== 'web' ? (
            <Image
              source={AMBER_GLOW_SOFT}
              style={{ width: glowSize, height: glowSize, tintColor: visual.glowColor }}
              resizeMode="contain"
            />
          ) : null}
        </Reanimated.View>
      ) : null}
      <Image
        source={isDark ? ARTIFACT_CAPSULE_DARK : ARTIFACT_CAPSULE_LIGHT}
        style={{ width: size, height: size, opacity: visual.opacity }}
        resizeMode="contain"
      />
      {visual.ember ? (
        <View
          pointerEvents="none"
          testID="capsule-ember"
          style={[
            styles.ember,
            {
              width: Math.max(10, Math.round(size * 0.22)),
              height: Math.max(10, Math.round(size * 0.22)),
              borderRadius: Math.max(5, Math.round(size * 0.11)),
              top: size / 2 - Math.max(5, Math.round(size * 0.11)),
              marginLeft: -Math.max(5, Math.round(size * 0.11)),
            },
          ]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  glow: {
    position: 'absolute',
    left: '50%',
  },
  ember: {
    position: 'absolute',
    left: '50%',
    backgroundColor: 'rgba(255,196,120,0.55)',
  },
});
