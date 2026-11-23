import type { AvatarKey } from '@/auth/types';

export type EmotionKey =
  | 'joy'
  | 'excited'
  | 'missing'
  | 'calm'
  | 'expecting'
  | 'cozy'
  | 'tired'
  | 'sad'
  | 'heartbroken'
  | 'anxious'
  | 'angry'
  | 'confused'
  | 'understood'
  | 'other';

export type MessageAuthor = 'me' | 'partner';
export type CommunicationStatusKind =
  | 'available'
  | 'coolDown'
  | 'unavailable'
  | 'replyBy';

export interface Emotion {
  key: EmotionKey;
  label: string;
  icon: string;
  color: string;
  tint: string;
}

export interface ChatMessage {
  id: string;
  author: MessageAuthor;
  text: string;
  time: string;
}

export interface PartnerStatus {
  kind: CommunicationStatusKind;
  expiresAt: string;
}

export interface StatusCard {
  id: string;
  ownerId: 'me' | 'partner';
  ownerName: string;
  ownerAvatarKey: AvatarKey;
  ownerAvatarUrl?: string | null;
  emotion: EmotionKey;
  note: string;
  publishedAt: string;
  expiresAt: string;
  hasPhoto: boolean;
  photoUrl?: string | null;
}

export interface CapsuleVoiceAudio {
  uri: string;
  contentType: string;
  sizeBytes: number;
  fileName: string;
}

export type MemoryKind = 'status' | 'capsule' | 'message';

export interface MemoryEntry {
  id: string;
  sourceId: string;
  kind: MemoryKind;
  title: string;
  body: string;
  date: string;
  createdAt: string;
  ownerName: string;
  ownerAvatarKey?: AvatarKey;
  emotion?: EmotionKey;
  icon: string;
  tint: string;
  favorite: boolean;
  hasPhoto: boolean;
  media: Record<string, unknown> | null;
}

export interface MaMaiMessage {
  id: string;
  author: 'mamai' | 'me';
  text: string;
  time: string;
  createdAt: string;
  kind?: 'text' | 'systemCard';
}

export interface MessageNotification {
  id: string;
  kind: 'system' | 'partner' | 'mamai';
  title: string;
  body: string;
  time: string;
  icon: string;
  tint: string;
}
