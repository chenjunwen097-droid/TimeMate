import { Image, type ImageSourcePropType } from 'react-native';

import type { EmotionKey } from '@/prototype/types';

const EMOTION_SOURCES: Record<
  Exclude<EmotionKey, 'understood' | 'other'>,
  ImageSourcePropType
> = {
  joy: require('../../assets/emotions/joy.png'),
  excited: require('../../assets/emotions/excited.png'),
  missing: require('../../assets/emotions/missing.png'),
  calm: require('../../assets/emotions/calm.png'),
  expecting: require('../../assets/emotions/expecting.png'),
  cozy: require('../../assets/emotions/cozy.png'),
  tired: require('../../assets/emotions/tired.png'),
  sad: require('../../assets/emotions/sad.png'),
  heartbroken: require('../../assets/emotions/heartbroken.png'),
  anxious: require('../../assets/emotions/anxious.png'),
  angry: require('../../assets/emotions/angry.png'),
  confused: require('../../assets/emotions/confused.png'),
};

export function normalizeEmotionKey(
  key: string | null | undefined,
): Exclude<EmotionKey, 'understood' | 'other'> {
  if (key === 'understood') return 'excited';
  if (key === 'other') return 'calm';
  if (key && key in EMOTION_SOURCES) {
    return key as Exclude<EmotionKey, 'understood' | 'other'>;
  }
  return 'joy';
}

export function EmotionIcon({
  emotionKey,
  size = 28,
}: {
  emotionKey: string | null | undefined;
  size?: number;
}) {
  const normalized = normalizeEmotionKey(emotionKey);
  return (
    <Image
      accessibilityLabel={`心情图标 ${normalized}`}
      source={EMOTION_SOURCES[normalized]}
      style={{ width: size, height: size }}
      resizeMode="contain"
    />
  );
}
