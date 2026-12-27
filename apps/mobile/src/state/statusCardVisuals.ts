import type { EmotionKey } from '../assets/placeholderSpec';

/** Readable platform emoji shown while a local emotion illustration is loading or if it fails. */
export const EMOTION_FACE_FALLBACKS: Record<EmotionKey, string> = {
  joy: '😊',
  excited: '🤩',
  missing: '🥺',
  calm: '😌',
  expecting: '🤗',
  cozy: '☺️',
  tired: '😴',
  sad: '😢',
  heartbroken: '😭',
  anxious: '😰',
  angry: '😠',
  confused: '😕',
};

export type StatusCardAvatarPresentation =
  | { kind: 'image'; uri: string }
  | { kind: 'fallback'; glyph: string };

export function resolveStatusCardAvatar(
  avatarUrl: string | null | undefined,
  fallbackGlyph: string,
  imageFailed = false,
): StatusCardAvatarPresentation {
  const uri = avatarUrl?.trim();
  if (uri && !imageFailed) return { kind: 'image', uri };
  return { kind: 'fallback', glyph: fallbackGlyph };
}
