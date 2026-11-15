import type { AuthenticatedRequest } from './client';
import type {
  UnderstandingFeedback,
  UnderstandingFeedbackState,
  UnderstandingFeedbackTransport,
} from '@/understandingFeedback/types';

export function setUnderstandingFeedback(
  request: AuthenticatedRequest,
  messageId: string,
  state: UnderstandingFeedbackState,
): Promise<UnderstandingFeedback> {
  return request<UnderstandingFeedback>(
    `/api/v1/messages/${encodeURIComponent(messageId)}/understanding-feedback`,
    {
      method: 'PUT',
      body: JSON.stringify({ state }),
    },
  );
}

export function withdrawUnderstandingFeedback(
  request: AuthenticatedRequest,
  messageId: string,
): Promise<void> {
  return request<void>(
    `/api/v1/messages/${encodeURIComponent(messageId)}/understanding-feedback`,
    { method: 'DELETE' },
  );
}

export function createUnderstandingFeedbackTransport(
  request: AuthenticatedRequest,
): UnderstandingFeedbackTransport {
  return {
    set: (messageId, state) =>
      setUnderstandingFeedback(request, messageId, state),
    withdraw: (messageId) =>
      withdrawUnderstandingFeedback(request, messageId),
  };
}
