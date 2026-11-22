import type { AvatarKey } from '@/auth/types';
import type { EmotionKey } from '@/prototype/types';

export interface SharedStatusCard {
  id: string;
  owner_id: string;
  owner_name: string;
  owner_avatar_key: AvatarKey;
  owner_avatar_url?: string | null;
  emotion: EmotionKey;
  note: string;
  has_photo: boolean;
  photo_url?: string | null;
  published_at: string;
  expires_at: string;
}

export interface SharedStatusCardCollection {
  mine: SharedStatusCard | null;
  partner: SharedStatusCard | null;
  memories: SharedStatusCard[];
}

export interface PublishStatusCardPayload {
  emotion: EmotionKey;
  note: string;
  has_photo: boolean;
  photo_object_key?: string | null;
}

export interface SharedStatusCardTransport {
  load: () => Promise<SharedStatusCardCollection>;
  publish: (payload: PublishStatusCardPayload) => Promise<SharedStatusCard>;
  removeMemory: (cardId: string) => Promise<void>;
  cancelActive?: () => Promise<void>;
}
