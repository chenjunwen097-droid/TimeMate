import { useEffect } from 'react';
import {
  AccessibilityInfo,
  Image,
  type ImageResizeMode,
  type ImageSourcePropType,
  type ImageStyle,
  Platform,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Reanimated, {
  Easing,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

const AMBER_GLOW_SOFT = require('../../../assets/home/amber-glow-soft.png');

export type AssetBlendMode = 'normal' | 'lighten' | 'screen' | 'multiply';

export interface FeatheredAssetProps {
  source: ImageSourcePropType;
  size?: number;
  width?: number;
  height?: number;
  resizeMode?: ImageResizeMode;
  glowColor?: string;
  glowOpacity?: number;
  blendMode?: AssetBlendMode;
  accessibilityLabel?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
  imageStyle?: StyleProp<ImageStyle>;
}

export interface BreathingFeatheredAssetProps extends FeatheredAssetProps {
  breathing?: boolean;
  duration?: number;
  /** Phase offset in ms so sibling cards breathe out of sync (0 / 650 / 1300 / 1950). */
  delayMs?: number;
}

function toRgba(hexOrColor: string, alpha: number): string {
  const cleaned = hexOrColor.trim();
  const match = /^#([0-9a-f]{6})$/i.exec(cleaned);
  if (!match) return cleaned;
  const hex = match[1];
  const r = Number.parseInt(hex.slice(0, 2), 16);
  const g = Number.parseInt(hex.slice(2, 4), 16);
  const b = Number.parseInt(hex.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * One layer of the dual-layer breathing halo. Rendering mirrors
 * SoftRadialGlow (pre-baked feathered PNG on native, true CSS
 * radial-gradient + blur on web) so the halo never has a hard edge.
 * Driven by a shared 0..1 progress value so both layers stay in sync.
 */
function BreathingGlowLayer({
  size,
  color,
  midColor,
  progress,
  minOpacity,
  maxOpacity,
  minScale,
  maxScale,
}: {
  size: number;
  color: string;
  midColor: string;
  progress: SharedValue<number>;
  minOpacity: number;
  maxOpacity: number;
  minScale: number;
  maxScale: number;
}) {
  const animatedStyle = useAnimatedStyle(() => {
    const t = progress.value;
    return {
      opacity: minOpacity + (maxOpacity - minOpacity) * t,
      transform: [{ scale: minScale + (maxScale - minScale) * t }],
    };
  });

  const webGradientStyle =
    Platform.OS === 'web'
      ? ({
          backgroundImage: `radial-gradient(circle, ${color} 0%, ${midColor} 38%, transparent 72%)`,
          filter: 'blur(16px)',
        } as unknown as ViewStyle)
      : undefined;

  return (
    <Reanimated.View
      pointerEvents="none"
      style={[
        { width: size, height: size, borderRadius: size / 2 },
        webGradientStyle,
        styles.glowCenter,
        animatedStyle,
      ]}
    >
      {Platform.OS !== 'web' ? (
        <Image
          source={AMBER_GLOW_SOFT}
          style={{ width: size, height: size }}
          resizeMode="contain"
        />
      ) : null}
    </Reanimated.View>
  );
}

/**
 * Renders pre-feathered RGBA visual assets inside cards with optional
 * ambient warm glow and native blend mode without clipping silhouettes.
 */
export function FeatheredAsset({
  source,
  size = 96,
  width,
  height,
  resizeMode = 'contain',
  glowColor,
  glowOpacity = 0.28,
  blendMode = 'normal',
  accessibilityLabel,
  testID,
  style,
  imageStyle,
}: FeatheredAssetProps) {
  return (
    <BreathingFeatheredAsset
      source={source}
      size={size}
      width={width}
      height={height}
      resizeMode={resizeMode}
      glowColor={glowColor}
      glowOpacity={glowOpacity}
      breathing={false}
      blendMode={blendMode}
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      style={style}
      imageStyle={imageStyle}
    />
  );
}

/**
 * Adds a smooth ambient breathing halo behind lossless RGBA assets,
 * keeping the foreground silhouette sharp while blending warmth into GlassCard.
 *
 * P2 无损融底：对未抠图的均匀底色 RGB 资产（首页 4 张功能图标），
 * 用 `blendMode="lighten"`（深色深底）或 `"multiply"`（浅色白底）让底色
 * 在渲染阶段自然消失，不再做硬阈值抠图。底色均匀且对象约占画面 72%，
 * 混合模式已足以让方形边缘不可见，故不另加 SVG 径向羽化遮罩
 * （见 .scratch/ui-polish/p2.md）。
 *
 * V2 双层呼吸（timemate_ui.md §四.2）：外环 Ambient Halo 与内核 Core Bloom
 * 同步呼吸，峰值约为谷值的 5 倍，肉眼可见由弱变强：
 * - Halo：opacity 0.08 → 0.52，scale 0.70 → 1.14；
 * - Core：opacity 0.14 → 0.68，scale 0.78 → 1.05；
 * - 周期 3000ms，Easing.inOut(Easing.cubic)，光晕在图标底层，不遮挡五官。
 * 4 张卡用 delayMs 错峰（0 / 650 / 1300 / 1950ms）。
 * 双层在本文件内用 Reanimated 直接实现（SoftRadialGlow 无 delay/phase
 * 能力，LivingAmberGlow.tsx 是 A 路领地，不改）。
 */
export function BreathingFeatheredAsset({
  source,
  size = 96,
  width,
  height,
  resizeMode = 'contain',
  glowColor,
  glowOpacity = 0.32,
  breathing = true,
  duration = 3000,
  delayMs = 0,
  blendMode = 'normal',
  accessibilityLabel,
  testID,
  style,
  imageStyle,
}: BreathingFeatheredAssetProps) {
  const w = width ?? size;
  const h = height ?? size;
  const glowSize = Math.round(Math.max(w, h) * 1.18);
  const haloSize = Math.round(glowSize * 1.3);
  const progress = useSharedValue(0);

  useEffect(() => {
    if (!breathing) {
      // Static: hold at peak so the combined dual-layer opacity
      // (~0.85) matches the previous single static layer (0.85).
      progress.value = 1;
      return undefined;
    }
    if (process.env.JEST_WORKER_ID) {
      progress.value = 0.5;
      return undefined;
    }

    let cancelled = false;
    const startLoop = () => {
      if (cancelled) return;
      progress.value = withDelay(
        delayMs,
        withRepeat(
          withTiming(1, {
            duration,
            easing: Easing.inOut(Easing.cubic),
          }),
          -1,
          true,
        ),
      );
    };

    if (Platform.OS === 'web') {
      const reduced =
        typeof globalThis.window !== 'undefined' &&
        typeof globalThis.window.matchMedia === 'function' &&
        globalThis.window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduced) {
        progress.value = 0.5;
        return undefined;
      }
      startLoop();
      return () => {
        cancelled = true;
      };
    }

    void AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (reduced) {
          progress.value = 0.5;
          return;
        }
        startLoop();
      })
      .catch(() => {
        startLoop();
      });

    return () => {
      cancelled = true;
    };
  }, [breathing, duration, delayMs, progress]);

  const blendStyle =
    blendMode !== 'normal'
      ? ({ mixBlendMode: blendMode } as ImageStyle)
      : undefined;

  return (
    <View style={[styles.root, { width: w, height: h }, style]}>
      {glowColor ? (
        <>
          <BreathingGlowLayer
            size={haloSize}
            color={toRgba(glowColor, glowOpacity)}
            midColor={toRgba(glowColor, glowOpacity * 0.42)}
            progress={progress}
            minOpacity={0.08}
            maxOpacity={0.52}
            minScale={0.7}
            maxScale={1.14}
          />
          <BreathingGlowLayer
            size={glowSize}
            color={toRgba(glowColor, glowOpacity)}
            midColor={toRgba(glowColor, glowOpacity * 0.42)}
            progress={progress}
            minOpacity={0.14}
            maxOpacity={0.68}
            minScale={0.78}
            maxScale={1.05}
          />
        </>
      ) : null}
      <Image
        accessibilityLabel={accessibilityLabel}
        testID={testID}
        source={source}
        resizeMode={resizeMode}
        style={[{ width: w, height: h }, blendStyle, imageStyle]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  glowCenter: {
    position: 'absolute',
  },
});
