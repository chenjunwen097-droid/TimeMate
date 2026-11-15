import type { AuthenticatedRequest } from './client';
import type {
  ResponseDraftCheck,
  ResponseGuidance,
  ResponseGuidanceTransport,
} from '@/responseGuidance/types';

export function requestResponseGuidance(
  request: AuthenticatedRequest,
  messageId: string,
): Promise<ResponseGuidance> {
  return request<ResponseGuidance>(
    `/api/v1/messages/${encodeURIComponent(messageId)}/response-guidance`,
    { method: 'POST' },
  );
}

export function checkResponseDraft(
  request: AuthenticatedRequest,
  messageId: string,
  draft: string,
): Promise<ResponseDraftCheck> {
  return request<ResponseDraftCheck>(
    `/api/v1/messages/${encodeURIComponent(messageId)}/response-guidance/check`,
    {
      method: 'POST',
      body: JSON.stringify({ draft }),
    },
  );
}

export function createResponseGuidanceTransport(
  request: AuthenticatedRequest,
): ResponseGuidanceTransport {
  return {
    generate: (messageId) => requestResponseGuidance(request, messageId),
    check: (messageId, draft) =>
      checkResponseDraft(request, messageId, draft),
  };
}
