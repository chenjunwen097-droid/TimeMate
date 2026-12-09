import {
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

import { SoftRadialGlow } from '@/components/LivingAmberGlow';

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
  duration = 2800,
  blendMode = 'normal',
  accessibilityLabel,
  testID,
  style,
  imageStyle,
}: BreathingFeatheredAssetProps) {
  const w = width ?? size;
  const h = height ?? size;
  const glowSize = Math.round(Math.max(w, h) * 1.18);

  const blendStyle =
    blendMode !== 'normal'
      ? ({ mixBlendMode: blendMode } as ImageStyle)
      : undefined;

  return (
    <View style={[styles.root, { width: w, height: h }, style]}>
      {glowColor ? (
        <SoftRadialGlow
          size={glowSize}
          color={toRgba(glowColor, glowOpacity)}
          midColor={toRgba(glowColor, glowOpacity * 0.42)}
          minOpacity={breathing ? 0.56 : 0.85}
          maxOpacity={breathing ? 1 : 0.85}
          minScale={breathing ? 0.94 : 1}
          maxScale={breathing ? 1.08 : 1}
          durationMs={duration}
          style={[
            styles.glowCenter,
            Platform.OS === 'web'
              ? ({ mixBlendMode: 'screen' } as unknown as ViewStyle)
              : undefined,
          ]}
        />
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
