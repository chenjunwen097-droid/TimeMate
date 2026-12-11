import { Image, Platform, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import Reanimated, {
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';

import {
  capsuleStateLabel,
  capsuleVisualStateFor,
  bottleStateFor,
  type CapsuleBottle,
  type CapsuleLayer,
} from './capsuleSea';
import { capsuleAssetSizeFor, capsuleFloatParams } from './capsuleSeaLayout';

// 瓶子模样就是胶囊模样：首页/封存同款发光胶囊资产，透明底 normal 渲染。
const ARTIFACT_CAPSULE_DARK = require('../../../assets/home/artifact-capsule-dark.png');
const ARTIFACT_CAPSULE_LIGHT = require('../../../assets/home/artifact-capsule-light.png');
const AMBER_GLOW_SOFT = require('../../../assets/home/amber-glow-soft.png');

/** 推近聚焦（票05）：居中放大倍数与动画时长（缓出在 capsule.tsx 接线）。 */
export const CAPSULE_FOCUS_SCALE = 2.2;
export const CAPSULE_FOCUS_DURATION_MS = 450;

export type CapsuleFocusState = 'panorama' | 'focused' | 'receded';

/**
 * 推近动效路径：正常缩放位移居中；减少动态改淡入淡出（无缩放位移，
 * 规格 §4/§5）。纯函数供路径测试。
 */
export function capsuleFocusMotion(reduceMotion: boolean) {
  return reduceMotion
    ? { mode: 'fade' as const, focusedScale: 1, recededScale: 1, translateToCenter: false }
    : {
        mode: 'zoom' as const,
        focusedScale: CAPSULE_FOCUS_SCALE,
        recededScale: 0.88,
        translateToCenter: true,
      };
}

export interface CapsuleFocusTransform {
  opacity: number;
  scale: number;
  translateX: number;
  translateY: number;
}

/**
 * 聚焦变换（progress 0=全景 1=推近完成）：focused 居中放大 2.2 倍，
 * receded 降透明微缩退后；减少动态时 focused 只淡入、其余只淡出。
 */
export function capsuleFocusTransform(args: {
  focus: CapsuleFocusState;
  progress: number;
  translateX: number;
  translateY: number;
  reduceMotion: boolean;
}): CapsuleFocusTransform {
  'worklet';
  const { focus, progress, translateX, translateY, reduceMotion } = args;
  const p = Math.min(1, Math.max(0, progress));
  if (focus === 'panorama' || p === 0) {
    // 淡入路径在 progress=0 时 focused 应全透明，其余为全景恒等。
    if (focus === 'focused' && reduceMotion) {
      return { opacity: 0, scale: 1, translateX: 0, translateY: 0 };
    }
    return { opacity: 1, scale: 1, translateX: 0, translateY: 0 };
  }
  if (focus === 'focused') {
    if (reduceMotion) {
      return { opacity: p, scale: 1, translateX: 0, translateY: 0 };
    }
    return {
      opacity: 1,
      scale: 1 + (CAPSULE_FOCUS_SCALE - 1) * p,
      translateX: translateX * p,
      translateY: translateY * p,
    };
  }
  return {
    opacity: 1 - 0.65 * p,
    scale: reduceMotion ? 1 : 1 - 0.12 * p,
    translateX: 0,
    translateY: 0,
  };
}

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
  /** 聚焦状态（票05）：panorama 全景 / focused 推近居中 / receded 退后。 */
  focus?: CapsuleFocusState;
  /** 推近进度 0..1 共享值（450ms 缓出由 capsule.tsx 驱动）。 */
  focusProgress?: SharedValue<number>;
  /** focused 时移到海景中心的位移（capsule.tsx 按布局点算出）。 */
  focusTranslateX?: number;
  focusTranslateY?: number;
  /** 系统减少动态效果：推近改淡入淡出。 */
  reduceMotion?: boolean;
  /** 当前时刻（超72h静候判定）；缺省按寄出时刻（不静候）。 */
  nowMs?: number;
  onPress: (bottle: CapsuleBottle) => void;
}

/**
 * 海中胶囊（capsule-sea-v6 票04）：胶囊资产即瓶体，
 * 大小 = 时长编码 × 层缩放（1/0.85/0.7），颜色统一暖琥珀；
 * 未拆亮核呼吸光晕（超72h静候变慢偏珊瑚），已拆余烬火星不熄死，
 * 海面胶囊带倒影涟漪。
 * 浮动倾斜由共享时钟驱动：海面明显、浅滩慢、海底静止。
 */
export function CapsuleBottleView({
  bottle,
  isDark,
  layer = 'surface',
  phase = 0,
  totalCount = 0,
  clock,
  focus = 'panorama',
  focusProgress,
  focusTranslateX = 0,
  focusTranslateY = 0,
  reduceMotion = false,
  nowMs,
  onPress,
}: CapsuleBottleViewProps) {
  const fallback = useSharedValue(0);
  const value = clock ?? fallback;
  const size = capsuleAssetSizeFor(bottle.durationSeconds, layer);
  const visual = capsuleVisualStateFor(bottle, layer, nowMs ?? Date.parse(bottle.createdAt));
  const floatParams = capsuleFloatParams(layer, totalCount);
  const cycles = floatParams.periodMs > 0 ? 12000 / floatParams.periodMs : 0;

  const focusValue = focusProgress ?? fallback;
  const floatStyle = useAnimatedStyle(() => {
    const progress = focus === 'panorama' ? 0 : focusValue.value;
    const focusTransform = capsuleFocusTransform({
      focus,
      progress,
      translateX: focusTranslateX,
      translateY: focusTranslateY,
      reduceMotion,
    });
    // 推近居中后浮动收敛到静止，胶囊不糊不晃；退后者保留浮动。
    const floatDamp = focus === 'focused' ? 1 - progress : 1;
    let floatY = 0;
    let tilt = 0;
    if (floatParams.enabled && cycles !== 0) {
      const angle = (value.value * cycles + phase) * Math.PI * 2;
      floatY = Math.sin(angle) * floatParams.amplitudePx * floatDamp;
      tilt = Math.cos(angle) * floatParams.tiltDeg * floatDamp;
    }
    return {
      opacity: focusTransform.opacity,
      transform: [
        { translateX: focusTransform.translateX },
        { translateY: focusTransform.translateY + floatY },
        { scale: focusTransform.scale },
        { rotate: `${tilt}deg` },
      ],
    };
  }, [focus, focusTranslateX, focusTranslateY, reduceMotion, phase, cycles, floatParams.enabled, floatParams.amplitudePx, floatParams.tiltDeg]);

  // 亮核呼吸：光晕明暗+缩放，超72h静候呼吸变慢（周期由视觉态给）。
  const breathCycles = visual.breathPeriodMs > 0 ? 12000 / visual.breathPeriodMs : 0;
  const glowStyle = useAnimatedStyle(() => {
    const wave =
      breathCycles === 0
        ? 0.5
        : 0.5 + 0.5 * Math.sin((value.value * breathCycles + phase) * Math.PI * 2);
    return {
      opacity: (0.32 + 0.4 * wave) * visual.intensity,
      transform: [{ scale: 0.88 + 0.24 * wave }],
    };
  }, [breathCycles, phase, visual.intensity]);
  // 海面倒影涟漪：压扁椭圆暖金柔光，随浮动相位缩放明暗。
  const rippleStyle = useAnimatedStyle(() => {
    const wave = 0.5 + 0.5 * Math.sin((value.value * cycles + phase) * Math.PI * 2);
    // 推近时涟漪随胶囊放大成横条，聚焦进度内淡出。
    const focusFade = focus === 'focused' ? 1 - focusValue.value : 1;
    return {
      opacity: ((visual.ember ? 0.08 : 0.14) + 0.12 * wave) * focusFade,
      transform: [{ scaleX: 0.9 + 0.25 * wave }, { scaleY: 0.9 + 0.15 * wave }],
    };
  }, [cycles, phase, visual.ember, focus]);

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
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${bottle.senderName}的情感胶囊，${bottle.durationSeconds}秒，${capsuleStateLabel(bottleStateFor(bottle))}`}
      accessibilityHint={
        focus === 'focused' ? '再点一次打开这枚胶囊' : '点按推近查看'
      }
      onPress={() => onPress(bottle)}
      style={({ pressed }) => [styles.touch, pressed && styles.pressed]}
    >
      <Reanimated.View style={[styles.wrap, floatStyle]}>
        {layer === 'surface' ? (
          <Reanimated.View
            pointerEvents="none"
            testID="capsule-ripple"
            style={[
              styles.ripple,
              rippleStyle,
              {
                width: Math.round(size * 1.25),
                height: Math.round(size * 0.18),
                borderRadius: Math.round(size * 0.09),
                top: Math.round(size * 0.86),
                marginLeft: -Math.round(size * 0.625),
                backgroundColor: visual.overdue ? 'rgba(242,155,114,0.5)' : 'rgba(255,184,100,0.5)',
              },
            ]}
          />
        ) : null}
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
  ripple: {
    position: 'absolute',
    left: '50%',
  },
  ember: {
    position: 'absolute',
    left: '50%',
    backgroundColor: 'rgba(255,196,120,0.55)',
  },
});
