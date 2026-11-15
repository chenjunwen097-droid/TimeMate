import type { UnderstandingFeedback } from '@/understandingFeedback/types';

export interface RealtimeMessage {
  id: string;
  couple_id: string;
  sender_id: string;
  content: string;
  message_type: 'text';
  created_at: string;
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

export type RealtimeMessageEvent =
  | { type: 'message.new'; data: RealtimeMessage }
  | { type: 'message.read'; data: RealtimeMessageRead };

export interface MessageEventHandlers {
  onMessage: (message: RealtimeMessage) => void;
  onRead: (read: RealtimeMessageRead) => void;
  onConnected?: () => void;
  onDisconnected?: () => void;
}

export interface ConversationTransport {
  loadPage: (cursor?: string) => Promise<MessagePage>;
  sendMessage: (content: string, idempotencyKey: string) => Promise<RealtimeMessage>;
  markRead: (messageId: string) => Promise<RealtimeMessageRead>;
  subscribe: (handlers: MessageEventHandlers) => () => void;
}
