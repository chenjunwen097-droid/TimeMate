import type { AuthenticatedRequest } from './client';
import type {
  PartnerStatus,
  PartnerStatusCollection,
  PartnerStatusKind,
  PartnerStatusTransport,
} from '@/status/types';

export function getPartnerStatuses(
  request: AuthenticatedRequest,
): Promise<PartnerStatusCollection> {
  return request<PartnerStatusCollection>('/api/v1/partner-status');
}

export function setPartnerStatus(
  request: AuthenticatedRequest,
  kind: PartnerStatusKind,
  expiresAt?: string,
): Promise<PartnerStatus> {
  return request<PartnerStatus>('/api/v1/partner-status', {
    method: 'PUT',
    body: JSON.stringify({ kind, expires_at: expiresAt }),
  });
}

export function clearPartnerStatus(
  request: AuthenticatedRequest,
): Promise<void> {
  return request<void>('/api/v1/partner-status', { method: 'DELETE' });
}

export function createPartnerStatusTransport(
  request: AuthenticatedRequest,
): PartnerStatusTransport {
  return {
    load: () => getPartnerStatuses(request),
    set: (kind, expiresAt) => setPartnerStatus(request, kind, expiresAt),
    clear: () => clearPartnerStatus(request),
  };
}
