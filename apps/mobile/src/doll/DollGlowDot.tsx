/**
 * 共享灯点光团（光晕修复批，Williams 批准排查报告推荐）。
 *
 * 旧灯点「固定点」根因：纯色实心圆芯尺寸/亮度几乎不变，单层小光晕
 * 还被胶囊裁剪，呼吸只剩芯的明暗微调。本组件删实心芯，改双层光晕
 * （外环 Halo + 内核 Core，参数与首页四组件 BreathingFeatheredAsset
 * 同数值：opacity 谷峰比约 1:5、scale 0.70→1.14 / 0.78→1.05），
 * 中心只留一小团高亮渐变核（无纯色圆盘），光随呼吸胀缩散开。
 * 例外：守夜保留黑芯无光语义、失联灰弱光、想念双脉波形不变；
 * 统一呼吸时钟同相位（不学四卡错峰，同步是已定规格）。
 *
 * 羽化：原生预烘焙 alpha PNG（assets/home/amber-glow-soft.png，
 * RGB 恒定 alpha 渐变）+ tintColor 染状态色；Web 同参数
 * radial-gradient + blur（同 BreathingFeatheredAsset 平台分支惯例）。
 *
 * worklet 纪律：useAnimatedStyle 回调调用的每个函数都带 'worklet'
 * 标记（breathGainAt/missPulseGainAt 在 DollBigHeart 内已标记）。
 */
import { useEffect } from 'react';
import {
  Image,
  Platform,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';
import Reanimated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { useDollBreathClock } from './breathClock';
import { breathGainAt, missPulseGainAt } from './DollBigHeart';
import {
  DOLL_MISS_EVENT_DURATION_MS,
  DOLL_UNIFIED_BREATH_FLOOR,
  type DollPresenceState,
} from './protocol';

const AMBER_GLOW_SOFT = require('../../assets/home/amber-glow-soft.png');
/** 亮核光团资产（2026-12-12 新方向）：中心明亮核平台+柔和光晕尾的 alpha 剖面。 */
const GLOW_DOT = require('../../assets/doll/glow-dot.png');

/** 外环 Halo：与四组件 BreathingFeatheredAsset 外环同数值。 */
export const DOLL_GLOW_HALO = {
  minOpacity: 0.08,
  maxOpacity: 0.52,
  minScale: 0.7,
  maxScale: 1.14,
} as const;

/** 内核 Core：与四组件 BreathingFeatheredAsset 内核同数值。 */
export const DOLL_GLOW_CORE = {
  minOpacity: 0.14,
  maxOpacity: 0.68,
  minScale: 0.78,
  maxScale: 1.05,
} as const;

/**
 * 中心高亮渐变核：谷值保留最低可见度辨认状态色，峰值近满亮；
 * 只是渐变光团中心，不是纯色圆盘。
 */
export const DOLL_GLOW_KERNEL = {
  minOpacity: 0.55,
  maxOpacity: 1,
  minScale: 0.85,
  maxScale: 1.08,
} as const;

/**
 * 浅色模式光点增强（2026-12-12 晚 Williams：爱心过关，浅色
 * 8 状态灯光不清晰）。近白核贴近白底隐形、呼吸谷值光晕消失，
 * 故浅色单独抬谷值/峰值不透明度、加大芯层与内核、加状态色
 * 微描边环定形；深色参数保持原值不改。
 */
export const DOLL_GLOW_HALO_LIGHT = {
  minOpacity: 0.2,
  maxOpacity: 0.72,
  minScale: 0.74,
  maxScale: 1.16,
} as const;

export const DOLL_GLOW_CORE_LIGHT = {
  minOpacity: 0.42,
  maxOpacity: 0.98,
  minScale: 0.82,
  maxScale: 1.08,
} as const;

export const DOLL_GLOW_KERNEL_LIGHT = {
  minOpacity: 0.75,
  maxOpacity: 1,
  minScale: 0.88,
  maxScale: 1.1,
} as const;

/** 浅色光点亮度地板：滑条低档（约 30%）时光点仍可辨认状态。 */
export const DOLL_GLOW_LIGHT_BRIGHTNESS_FLOOR = 0.55;

/** 失联弱光系数：灰光比正常态弱一档（说明书 lost 散点弱光）。 */
const LOST_GLOW_FACTOR = 0.6;

/**
 * 单个灯点增益：守夜无光（0）；想念未触发时静态预览、触发后走
 * 双脉事件波形；其余（含待配对/失联）共用同一呼吸时钟同步闪烁。
 * missProgress01 < 0 表示想念事件未在进行。
 */
export function dollGlowGainAt(
  state: DollPresenceState,
  breath01: number,
  missProgress01: number,
): number {
  'worklet';
  if (state === 'dnd') return 0;
  if (state === 'miss') {
    if (missProgress01 < 0) return 0.55;
    return missPulseGainAt(missProgress01 * DOLL_MISS_EVENT_DURATION_MS);
  }
  return breathGainAt(breath01);
}

/** 增益（下限 0.15–峰值 1）归一到双层光晕的 0–1 呼吸进度。 */
function glowProgressAt(gain: number): number {
  'worklet';
  const t = (gain - DOLL_UNIFIED_BREATH_FLOOR) / (1 - DOLL_UNIFIED_BREATH_FLOOR);
  return Math.max(0, Math.min(1, t));
}

function toRgba(hexOrColor: string, alpha: number): string {
  const match = /^#([0-9a-f]{6})$/i.exec(hexOrColor.trim());
  if (!match) return hexOrColor;
  const hex = match[1];
  const r = Number.parseInt(hex.slice(0, 2), 16);
  const g = Number.parseInt(hex.slice(2, 4), 16);
  const b = Number.parseInt(hex.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** 状态色向暖白提亮（高亮核中心色，渲染期计算，非 worklet）。 */
function brighten(hex: string, t: number): string {
  const match = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return hex;
  const value = match[1];
  const mix = (channel: number, target: number) =>
    Math.round(channel + (target - channel) * t);
  const r = mix(Number.parseInt(value.slice(0, 2), 16), 255);
  const g = mix(Number.parseInt(value.slice(2, 4), 16), 243);
  const b = mix(Number.parseInt(value.slice(4, 6), 16), 224);
  const toHex = (channel: number) => channel.toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

interface GlowLayerSpec {
  minOpacity: number;
  maxOpacity: number;
  minScale: number;
  maxScale: number;
}

interface GlowLayerProps {
  testID: string;
  /** 布局占位边长（光晕以其几何中心为圆心溢出，不裁剪）。 */
  wrapSize: number;
  /** 本层光晕直径。 */
  size: number;
  color: string;
  /** Web 渐变中心/中段不透明度（原生由 PNG alpha 决定）。 */
  webCenterAlpha: number;
  webMidAlpha: number;
  blurPx: number;
  spec: GlowLayerSpec;
  /** 原生资产（默认柔光晕；亮核层传 glow-dot）。 */
  asset?: number;
  /** 浅色增强：亮度地板，滑条低档光点不消失。 */
  lightBoost?: boolean;
  state: DollPresenceState;
  breath: SharedValue<number>;
  missProgress: SharedValue<number>;
  brightness: SharedValue<number>;
}

function GlowLayer({
  testID,
  wrapSize,
  size,
  color,
  webCenterAlpha,
  webMidAlpha,
  blurPx,
  spec,
  asset,
  lightBoost,
  state,
  breath,
  missProgress,
  brightness,
}: GlowLayerProps) {
  const animatedStyle = useAnimatedStyle(() => {
    if (state === 'dnd') {
      return { opacity: 0, transform: [{ scale: spec.minScale }] };
    }
    const gain = dollGlowGainAt(state, breath.value, missProgress.value);
    const t = glowProgressAt(gain);
    const weak = state === 'lost' ? LOST_GLOW_FACTOR : 1;
    const effectiveBrightness = lightBoost
      ? Math.max(brightness.value, DOLL_GLOW_LIGHT_BRIGHTNESS_FLOOR)
      : brightness.value;
    return {
      opacity:
        (spec.minOpacity + (spec.maxOpacity - spec.minOpacity) * t) *
        weak *
        effectiveBrightness,
      transform: [
        { scale: spec.minScale + (spec.maxScale - spec.minScale) * t },
      ],
    };
  });

  const webGradientStyle =
    Platform.OS === 'web'
      ? ({
          backgroundImage: `radial-gradient(circle, ${toRgba(color, webCenterAlpha)} 0%, ${toRgba(color, webMidAlpha)} 38%, transparent 72%)`,
          filter: `blur(${blurPx}px)`,
        } as unknown as ViewStyle)
      : undefined;

  return (
    <Reanimated.View
      testID={testID}
      pointerEvents="none"
      style={[
        {
          position: 'absolute',
          width: size,
          height: size,
          left: (wrapSize - size) / 2,
          top: (wrapSize - size) / 2,
        },
        webGradientStyle,
        animatedStyle,
      ]}
    >
      {Platform.OS !== 'web' ? (
        <Image
          testID={`${testID}-image`}
          source={asset ?? AMBER_GLOW_SOFT}
          style={{ width: size, height: size, tintColor: color }}
          resizeMode="contain"
        />
      ) : null}
    </Reanimated.View>
  );
}

export interface DollGlowDotProps {
  state: DollPresenceState;
  /** 浅色模式增强清晰度（参数/尺寸/描边环/亮度地板）；深色不传。 */
  lightBoost?: boolean;
  /** 状态色（theme.dollLights[state]），外环光晕用。 */
  color: string;
  /**
   * 内核色 = 爱心中心色（coreColors 单一事实源，与大爱心中心
   * 同色）；不传回退状态色向暖白提亮。
   */
  coreColor?: string;
  /** 芯层增艳色（coreColors）；不传用状态色。 */
  glowColor?: string;
  /** 布局占位边长（默认 30，灯语页状态卡）。 */
  size?: number;
  /** 外环光晕直径（默认 48；首页胶囊传 40）。 */
  glowSize?: number;
  /** 全页共用呼吸时钟；不传则自取全局单例（同相位）。 */
  breath?: SharedValue<number>;
  /**
   * 想念事件进度 0–1（-1 未进行）。不传时组件内自管：state 变为
   * miss 即启动 8s 双脉（首页胶囊）；灯语页传页面共享值。
   */
  missProgress?: SharedValue<number>;
  /** 亮度 0.1–1，只由滑条控制；不传恒 1（首页胶囊）。 */
  brightness?: SharedValue<number>;
  /** 守夜黑芯在深色卡面上的描边色，保证芯可见但无光。 */
  coreBorderColor: string;
  testID?: string;
}

export function DollGlowDot({
  state,
  lightBoost,
  color,
  coreColor,
  glowColor,
  size = 30,
  glowSize = 48,
  breath: breathProp,
  missProgress: missProgressProp,
  brightness: brightnessProp,
  coreBorderColor,
  testID,
}: DollGlowDotProps) {
  const clockBreath = useDollBreathClock();
  const breath = breathProp ?? clockBreath;
  const internalMissProgress = useSharedValue(-1);
  const missProgress = missProgressProp ?? internalMissProgress;
  const fullBrightness = useSharedValue(1);
  const brightness = brightnessProp ?? fullBrightness;
  const baseTestID = testID ?? `doll-glow-${state}`;

  // 自管想念进度（首页胶囊）：进入 miss 态启动双脉，离开即清。
  const selfManagedMiss = missProgressProp === undefined;
  useEffect(() => {
    if (!selfManagedMiss) return undefined;
    if (state !== 'miss') {
      cancelAnimation(internalMissProgress);
      internalMissProgress.value = -1;
      return undefined;
    }
    if (process.env.JEST_WORKER_ID) {
      internalMissProgress.value = 0.1;
      return undefined;
    }
    internalMissProgress.value = 0;
    internalMissProgress.value = withTiming(1, {
      duration: DOLL_MISS_EVENT_DURATION_MS,
      easing: Easing.linear,
    });
    return () => cancelAnimation(internalMissProgress);
  }, [selfManagedMiss, state, internalMissProgress]);

  const coreSize = Math.round(glowSize * (lightBoost ? 0.82 : 0.72));
  const kernelSize = Math.round(glowSize * (lightBoost ? 0.52 : 0.44));
  const kernelColor = coreColor ?? brighten(color, 0.45);
  const ringSize = Math.round(glowSize * 0.58);

  return (
    <View
      testID={baseTestID}
      pointerEvents="none"
      style={{ width: size, height: size, overflow: 'visible' }}
    >
      <GlowLayer
        testID={`${baseTestID}-halo`}
        wrapSize={size}
        size={glowSize}
        color={color}
        webCenterAlpha={0.75}
        webMidAlpha={0.32}
        blurPx={Math.round(glowSize * 0.16)}
        spec={lightBoost ? DOLL_GLOW_HALO_LIGHT : DOLL_GLOW_HALO}
        lightBoost={lightBoost}
        state={state}
        breath={breath}
        missProgress={missProgress}
        brightness={brightness}
      />
      <GlowLayer
        testID={`${baseTestID}-core`}
        wrapSize={size}
        size={coreSize}
        color={glowColor ?? color}
        webCenterAlpha={1}
        webMidAlpha={0.5}
        blurPx={Math.round(glowSize * 0.11)}
        spec={lightBoost ? DOLL_GLOW_CORE_LIGHT : DOLL_GLOW_CORE}
        lightBoost={lightBoost}
        state={state}
        breath={breath}
        missProgress={missProgress}
        brightness={brightness}
      />
      {state === 'dnd' ? (
        // 守夜黑芯保留：无光语义，只留黑芯 + 描边保证可见。
        <View
          testID={`${baseTestID}-black-core`}
          pointerEvents="none"
          style={[
            styles.blackCore,
            {
              width: Math.max(9, Math.round(glowSize * 0.24)),
              height: Math.max(9, Math.round(glowSize * 0.24)),
              borderRadius: Math.max(9, Math.round(glowSize * 0.24)) / 2,
              left: (size - Math.max(9, Math.round(glowSize * 0.24))) / 2,
              top: (size - Math.max(9, Math.round(glowSize * 0.24))) / 2,
              backgroundColor: color,
              borderColor: coreBorderColor,
            },
          ]}
        />
      ) : (
        <>
          <GlowLayer
            testID={`${baseTestID}-kernel`}
            wrapSize={size}
            size={kernelSize}
            color={kernelColor}
            webCenterAlpha={1}
            webMidAlpha={0.8}
            blurPx={1}
            spec={lightBoost ? DOLL_GLOW_KERNEL_LIGHT : DOLL_GLOW_KERNEL}
            lightBoost={lightBoost}
            asset={GLOW_DOT}
            state={state}
            breath={breath}
            missProgress={missProgress}
            brightness={brightness}
          />
          {lightBoost ? (
            // 浅色状态色微描边环：给光团定形，贴近白底不糊边。
            <View
              testID={`${baseTestID}-light-ring`}
              pointerEvents="none"
              style={{
                position: 'absolute',
                width: ringSize,
                height: ringSize,
                borderRadius: ringSize / 2,
                borderWidth: 1.5,
                borderColor: toRgba(glowColor ?? color, 0.5),
                left: (size - ringSize) / 2,
                top: (size - ringSize) / 2,
              }}
            />
          ) : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  blackCore: {
    position: 'absolute',
    borderWidth: 1,
  },
});
