import type { AuthenticatedRequest } from './client';
import type {
  MessagePage,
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
  return request<RealtimeMessage>('/api/v1/messages', {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify({ content }),
  });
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
