import type { AuthenticatedRequest } from './client';
import type {
  ChatSummary,
  MessagePage,
  MessageType,
  RealtimeMessage,
  RealtimeMessageRead,
} from '@/messages/transport';

const PAGE_SIZE = 30;

export function getMessagePage(
  request: AuthenticatedRequest,
  cursor?: string,
): Promise<MessagePage> {
  const cursorQuery = cursor ? `&cursor=${encodeURIComponent(cursor)}` : '';
  return request<MessagePage>(
    `/api/v1/messages?limit=${PAGE_SIZE}${cursorQuery}`,
  );
}

export function sendTextMessage(
  request: AuthenticatedRequest,
  content: string,
  idempotencyKey: string,
): Promise<RealtimeMessage> {
  return sendSharedMessage(
    request,
    { content, message_type: 'text' },
    idempotencyKey,
  );
}

export function sendSharedMessage(
  request: AuthenticatedRequest,
  message: {
    content?: string;
    message_type?: MessageType;
    metadata?: Record<string, unknown>;
    reply_to_id?: string | null;
  },
  idempotencyKey: string,
): Promise<RealtimeMessage> {
  return request<RealtimeMessage>('/api/v1/messages', {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify(message),
  });
}

export function editTextMessage(
  request: AuthenticatedRequest,
  messageId: string,
  content: string,
): Promise<RealtimeMessage> {
  return request<RealtimeMessage>(
    `/api/v1/messages/${encodeURIComponent(messageId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ content }),
    },
  );
}

export function setMessageFavorite(
  request: AuthenticatedRequest,
  messageId: string,
  favorite: boolean,
): Promise<RealtimeMessage> {
  return request<RealtimeMessage>(
    `/api/v1/messages/${encodeURIComponent(messageId)}/favorite`,
    {
      method: 'PATCH',
      body: JSON.stringify({ favorite }),
    },
  );
}

export function deleteMessage(
  request: AuthenticatedRequest,
  messageId: string,
  scope: 'me' | 'everyone',
): Promise<void> {
  return request<void>(
    `/api/v1/messages/${encodeURIComponent(messageId)}?scope=${scope}`,
    { method: 'DELETE' },
  );
}

export function markTextMessageRead(
  request: AuthenticatedRequest,
  messageId: string,
): Promise<RealtimeMessageRead> {
  return request<RealtimeMessageRead>(
    `/api/v1/messages/${encodeURIComponent(messageId)}/read`,
    { method: 'POST' },
  );
}

export function markMessagesReadBatch(
  request: AuthenticatedRequest,
  messageIds: string[],
): Promise<{ marked_message_ids: string[] }> {
  return request<{ marked_message_ids: string[] }>('/api/v1/messages/read/batch', {
    method: 'POST',
    body: JSON.stringify({ message_ids: messageIds }),
  });
}

export function getChatSummary(
  request: AuthenticatedRequest,
): Promise<ChatSummary> {
  return request<ChatSummary>('/api/v1/messages/summary');
}

export function openCapsuleMessage(
  request: AuthenticatedRequest,
  messageId: string,
): Promise<RealtimeMessage> {
  return request<RealtimeMessage>(
    `/api/v1/messages/${encodeURIComponent(messageId)}/capsule/open`,
    { method: 'POST' },
  );
}

export function transcribeVoiceMessage(
  request: AuthenticatedRequest,
  messageId: string,
): Promise<{ message_id: string; transcript: string }> {
  return request<{ message_id: string; transcript: string }>(
    `/api/v1/messages/${encodeURIComponent(messageId)}/transcribe`,
    { method: 'POST' },
  );
}
