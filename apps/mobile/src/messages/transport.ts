import type { UnderstandingFeedback } from '@/understandingFeedback/types';

export type MessageType =
  | 'text'
  | 'capsule'
  | 'image'
  | 'file'
  | 'sticker'
  | 'voice'
  | 'video';

export interface MessageReplyPreview {
  id: string;
  sender_id: string;
  content: string;
  message_type: string;
  recalled_at: string | null;
  capsule_opened?: boolean;
}

export interface RealtimeMessage {
  id: string;
  couple_id: string;
  sender_id: string;
  content: string;
  message_type: MessageType;
  metadata?: Record<string, unknown>;
  reply_to?: MessageReplyPreview | null;
  favorite?: boolean;
  /** Capsule secrecy: sealed = recipient has not unsealed; content/url absent. */
  capsule_opened?: boolean;
  capsule_sealed?: boolean;
  created_at: string;
  edited_at?: string | null;
  recalled_at?: string | null;
  understanding_feedback?: UnderstandingFeedback | null;
}

export interface RealtimeMessageRead {
  message_id: string;
  reader_id: string;
  read_at: string;
}

export interface MessagePage {
  items: RealtimeMessage[];
  next_cursor: string | null;
}

export interface ChatSummary {
  latest: RealtimeMessage | null;
  unread_count: number;
}

export interface RelationshipStateCardEvent {
  evaluation_id: string;
  state: string;
  signals: string[];
  summary: string;
  evaluated_at: string;
}

export type RealtimeMessageEvent =
  | { type: 'message.new'; data: RealtimeMessage }
  | { type: 'message.read'; data: RealtimeMessageRead }
  | { type: 'relationship.state_card'; data: RelationshipStateCardEvent };

export interface MessageEventHandlers {
  onMessage: (message: RealtimeMessage) => void;
  onRead: (read: RealtimeMessageRead) => void;
  onRelationshipStateCard?: (card: RelationshipStateCardEvent) => void;
  onConnected?: () => void;
  onDisconnected?: () => void;
}

export interface ConversationTransport {
  loadPage: (cursor?: string) => Promise<MessagePage>;
  sendMessage: (content: string, idempotencyKey: string) => Promise<RealtimeMessage>;
  sendRichMessage?: (
    message: {
      content?: string;
      message_type?: MessageType;
      metadata?: Record<string, unknown>;
      reply_to_id?: string | null;
    },
    idempotencyKey: string,
  ) => Promise<RealtimeMessage>;
  editMessage?: (messageId: string, content: string) => Promise<RealtimeMessage>;
  setFavorite?: (messageId: string, favorite: boolean) => Promise<RealtimeMessage>;
  deleteMessage?: (messageId: string, scope: 'me' | 'everyone') => Promise<void>;
  transcribeVoiceMessage?: (
    messageId: string,
  ) => Promise<{ message_id: string; transcript: string }>;
  /** Unseal a capsule (recipient only); returns the revealed message. */
  openCapsule?: (messageId: string) => Promise<RealtimeMessage>;
  markRead: (messageId: string) => Promise<RealtimeMessageRead>;
  markReadBatch?: (messageIds: string[]) => Promise<void>;
  subscribe: (handlers: MessageEventHandlers) => () => void;
}
