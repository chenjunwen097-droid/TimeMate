import { Image, Platform, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import Reanimated, {
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';

import {
  capsuleGlowFor,
  capsuleStateLabel,
  bottleStateFor,
  formatCapsuleDuration,
  type CapsuleBottle,
  type CapsuleLayer,
} from './capsuleSea';
import { capsuleAssetSizeFor, capsuleFloatParams } from './capsuleSeaLayout';

// 瓶子模样就是胶囊模样：首页/封存同款发光胶囊资产，透明底 normal 渲染。
const ARTIFACT_CAPSULE_DARK = require('../../../assets/home/artifact-capsule-dark.png');
const ARTIFACT_CAPSULE_LIGHT = require('../../../assets/home/artifact-capsule-light.png');
const AMBER_GLOW_SOFT = require('../../../assets/home/amber-glow-soft.png');

interface CapsuleBottleViewProps {
  bottle: CapsuleBottle;
  isDark: boolean;
  /** 所在层：决定层缩放、浮动幅度与深度压暗。 */
  layer?: CapsuleLayer;
  /** 浮动相位 0..1（id 哈希错开，不齐步）。 */
  phase?: number;
  /** 海中胶囊总数（>20 关浅滩浮动的降级判定）。 */
  totalCount?: number;
  /** 海景共享时钟；缺省静止。 */
  clock?: SharedValue<number>;
  onPress: (bottle: CapsuleBottle) => void;
}

/** 深度压暗：海面全亮、浅滩半透明悬浮、海底更暗。 */
const LAYER_OPACITY: Record<CapsuleLayer, number> = {
  surface: 1,
  shallows: 0.85,
  seabed: 0.6,
  mine: 1,
};

/**
 * 海中胶囊（capsule-sea-v6 票04）：胶囊资产即瓶体，
 * 大小 = 时长编码 × 层缩放（1/0.85/0.7），颜色统一暖琥珀，
 * 状态只由发光表达——未拆发光（羽化光晕）、拆完熄光，海底未拆光被压暗。
 * 浮动倾斜由共享时钟驱动：海面明显、浅滩慢、海底静止。
 */
export function CapsuleBottleView({
  bottle,
  isDark,
  layer = 'surface',
  phase = 0,
  totalCount = 0,
  clock,
  onPress,
}: CapsuleBottleViewProps) {
  const fallback = useSharedValue(0);
  const value = clock ?? fallback;
  const size = capsuleAssetSizeFor(bottle.durationSeconds, layer);
  const glow = capsuleGlowFor(bottle, layer);
  const floatParams = capsuleFloatParams(layer, totalCount);
  const cycles = floatParams.periodMs > 0 ? 12000 / floatParams.periodMs : 0;

  const floatStyle = useAnimatedStyle(() => {
    if (!floatParams.enabled || cycles === 0) {
      return { transform: [{ translateY: 0 }, { rotate: '0deg' }] };
    }
    const angle = (value.value * cycles + phase) * Math.PI * 2;
    return {
      transform: [
        { translateY: Math.sin(angle) * floatParams.amplitudePx },
        { rotate: `${Math.cos(angle) * floatParams.tiltDeg}deg` },
      ],
    };
  });

  const glowSize = Math.round(size * 1.55);
  const webGlowStyle =
    Platform.OS === 'web'
      ? ({
          backgroundImage:
            'radial-gradient(circle, rgba(255,184,100,0.85) 0%, rgba(255,170,80,0.35) 42%, transparent 72%)',
          filter: 'blur(6px)',
        } as unknown as ViewStyle)
      : undefined;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${bottle.senderName}的情感胶囊，${bottle.durationSeconds}秒，${capsuleStateLabel(bottleStateFor(bottle))}`}
      onPress={() => onPress(bottle)}
      style={({ pressed }) => [styles.touch, pressed && styles.pressed]}
    >
      <Reanimated.View style={[styles.wrap, floatStyle]}>
        {glow.glowing ? (
          <View
            pointerEvents="none"
            testID="capsule-glow"
            style={[
              styles.glow,
              webGlowStyle,
              {
                width: glowSize,
                height: glowSize,
                borderRadius: glowSize / 2,
                top: size / 2 - glowSize / 2,
                marginLeft: -glowSize / 2,
                opacity: 0.55 * glow.intensity,
              },
            ]}
          >
            {Platform.OS !== 'web' ? (
              <Image
                source={AMBER_GLOW_SOFT}
                style={{ width: glowSize, height: glowSize }}
                resizeMode="contain"
              />
            ) : null}
          </View>
        ) : null}
        <Image
          source={isDark ? ARTIFACT_CAPSULE_DARK : ARTIFACT_CAPSULE_LIGHT}
          style={{ width: size, height: size, opacity: LAYER_OPACITY[layer] }}
          resizeMode="contain"
        />
        <Text
          style={[
            styles.duration,
            { color: isDark ? 'rgba(255,226,180,0.92)' : '#8A5A2B' },
          ]}
        >
          {formatCapsuleDuration(bottle.durationSeconds)}
        </Text>
      </Reanimated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  touch: {
    minWidth: 56,
    minHeight: 64,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
    paddingVertical: 2,
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.96 }],
  },
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  glow: {
    position: 'absolute',
    left: '50%',
  },
  duration: {
    marginTop: -6,
    fontSize: 10,
    fontWeight: '700',
  },
});
