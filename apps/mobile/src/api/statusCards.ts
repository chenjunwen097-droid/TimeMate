import type { AuthenticatedRequest } from './client';
import type {
  PublishStatusCardPayload,
  SharedStatusCard,
  SharedStatusCardCollection,
  SharedStatusCardTransport,
} from '@/statusCards/types';

export function getStatusCards(
  request: AuthenticatedRequest,
): Promise<SharedStatusCardCollection> {
  return request<SharedStatusCardCollection>('/api/v1/status-cards');
}

export function publishStatusCard(
  request: AuthenticatedRequest,
  payload: PublishStatusCardPayload,
): Promise<SharedStatusCard> {
  return request<SharedStatusCard>('/api/v1/status-cards', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function createStatusCardTransport(
  request: AuthenticatedRequest,
): SharedStatusCardTransport {
  return {
    load: () => getStatusCards(request),
    publish: (payload) => publishStatusCard(request, payload),
    removeMemory: (cardId) =>
      request<void>(
        `/api/v1/status-cards/memories/${encodeURIComponent(cardId)}`,
        { method: 'DELETE' },
      ),
    cancelActive: () =>
      request<void>('/api/v1/status-cards/active', { method: 'DELETE' }),
  };
}
