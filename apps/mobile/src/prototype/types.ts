export type EmotionKey =
  | 'joy'
  | 'missing'
  | 'understood'
  | 'sad'
  | 'tired'
  | 'anxious'
  | 'angry'
  | 'calm'
  | 'other';

export type MessageAuthor = 'me' | 'partner';
export type FeedbackState = 'understood' | 'clarify' | 'moreTime';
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
  feedback?: FeedbackState;
}

export interface PartnerStatus {
  kind: CommunicationStatusKind;
  expiresAt: string;
}

export interface StatusCard {
  id: string;
  ownerId: 'me' | 'partner';
  ownerName: string;
  emotion: EmotionKey;
  note: string;
  publishedAt: string;
  expiresAt: string;
  hasPhoto: boolean;
}

export type MemoryKind = 'status' | 'capsule' | 'message';

export interface MemoryEntry {
  id: string;
  kind: MemoryKind;
  title: string;
  body: string;
  date: string;
  ownerName: string;
  icon: string;
  tint: string;
}

export interface MaMaiMessage {
  id: string;
  author: 'mamai' | 'me';
  text: string;
  time: string;
  kind?: 'text' | 'systemCard';
}

export interface PrivateReflection {
  emotion: string;
  trigger: string;
  need: string;
  response: string;
  drafts: {
    emotionOnly: string;
    needMinimal: string;
    original: string;
  };
}

export interface GuidanceOption {
  key: 'empathy' | 'listen' | 'action';
  title: string;
  summary: string;
  draft: string;
  icon: string;
  tint: string;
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
