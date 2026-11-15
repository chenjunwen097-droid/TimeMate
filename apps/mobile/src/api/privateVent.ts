import type { AuthenticatedRequest } from './client';
import type { PrivateReflection, PrivateVentTransport } from '@/privateVent/types';

export function createPrivateReflection(
  request: AuthenticatedRequest,
  text: string,
): Promise<PrivateReflection> {
  return request<PrivateReflection>('/api/v1/private-vents', {
    method: 'POST',
    body: JSON.stringify({ text }),
  });
}

export function createPrivateVentTransport(
  request: AuthenticatedRequest,
): PrivateVentTransport {
  return {
    createReflection: (text) => createPrivateReflection(request, text),
  };
}
