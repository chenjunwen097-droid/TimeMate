import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import { EMOTION_ASSETS } from '../assets/emotionAssets';
import {
  EMOTION_FACE_FALLBACKS,
  resolveStatusCardAvatar,
} from '../state/statusCardVisuals';
import { useThemeMode } from '../theme';
import { EmotionFace, type EmotionFaceProps } from './EmotionFace';

export function StatusCardEmotionIcon(props: EmotionFaceProps) {
  const mode = useThemeMode();
  if (mode === 'light') {
    return <EmotionFace {...props} />;
  }
  return <StatusCardImage {...props} />;
}

function StatusCardImage({
  emotion,
  size,
  accessibilityLabel,
}: EmotionFaceProps) {
  const [imageState, setImageState] = useState<'loading' | 'loaded' | 'failed'>('loading');
  useEffect(() => {
    setImageState('loading');
  }, [emotion]);

  return (
    <View style={[styles.emotionIconFrame, { width: size, height: size }]}>
      {imageState !== 'loaded' ? (
        <Text
          accessibilityLabel={accessibilityLabel}
          style={[styles.emotionFallback, { fontSize: size * 0.78 }]}
        >
          {EMOTION_FACE_FALLBACKS[emotion]}
        </Text>
      ) : null}
      {imageState !== 'failed' ? (
        <Image
          source={EMOTION_ASSETS[emotion]}
          style={[
            StyleSheet.absoluteFill,
            { width: size, height: size, opacity: imageState === 'loaded' ? 1 : 0 },
          ]}
          resizeMode="contain"
          fadeDuration={0}
          accessibilityLabel={accessibilityLabel}
          onLoad={() => setImageState('loaded')}
          onError={() => setImageState('failed')}
        />
      ) : null}
    </View>
  );
}

export function StatusCardAuthorAvatar({
  avatarUrl,
  fallbackGlyph,
  size,
  backgroundColor,
  foregroundColor,
  fallbackFontScale = 0.5,
  accessibilityLabel,
}: {
  avatarUrl: string | null | undefined;
  fallbackGlyph: string;
  size: number;
  backgroundColor: string;
  foregroundColor: string;
  fallbackFontScale?: number;
  accessibilityLabel: string;
}) {
  const [failedUri, setFailedUri] = useState<string | null>(null);
  useEffect(() => {
    setFailedUri(null);
  }, [avatarUrl]);

  const presentation = resolveStatusCardAvatar(
    avatarUrl,
    fallbackGlyph,
    Boolean(avatarUrl?.trim() && failedUri === avatarUrl.trim()),
  );
  if (presentation.kind === 'image') {
    return (
      <Image
        source={{ uri: presentation.uri }}
        style={{ width: size, height: size, borderRadius: size / 2 }}
        resizeMode="cover"
        accessibilityLabel={accessibilityLabel}
        onError={() => setFailedUri(presentation.uri)}
      />
    );
  }

  return (
    <View
      style={[
        styles.avatarFallback,
        { width: size, height: size, borderRadius: size / 2, backgroundColor },
      ]}
    >
      <Text
        accessibilityLabel={accessibilityLabel}
        style={[
          styles.avatarFallbackGlyph,
          { color: foregroundColor, fontSize: size * fallbackFontScale },
        ]}
      >
        {presentation.glyph}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  emotionIconFrame: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  emotionFallback: {
    includeFontPadding: false,
    textAlign: 'center',
  },
  avatarFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarFallbackGlyph: {
    fontWeight: '700',
    textAlign: 'center',
  },
});
