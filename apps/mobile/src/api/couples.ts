import type { AuthenticatedRequest } from './client';
import type { AvatarKey } from '@/auth/types';

export interface CoupleInvitation {
  id: string;
  code: string;
  expires_at: string;
  created_at: string;
}

export interface CouplePartner {
  // API intentionally omits partner email/gender (I9).
  id: string;
  nickname: string;
  avatar_key: AvatarKey;
  avatar_url?: string | null;
}

export interface Couple {
  id: string;
  partner: CouplePartner;
  created_at: string;
}

export async function getCurrentCouple(
  request: AuthenticatedRequest,
): Promise<Couple> {
  return request<Couple>('/api/v1/couples/me');
}

export async function createCoupleInvitation(
  request: AuthenticatedRequest,
): Promise<CoupleInvitation> {
  return request<CoupleInvitation>('/api/v1/couples/invitations', {
    method: 'POST',
  });
}

export async function getActiveCoupleInvitation(
  request: AuthenticatedRequest,
): Promise<CoupleInvitation> {
  return request<CoupleInvitation>('/api/v1/couples/invitations/active');
}

export async function bindCouple(
  request: AuthenticatedRequest,
  code: string,
): Promise<Couple> {
  return request<Couple>('/api/v1/couples/bind', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
}

export async function unlinkCurrentCouple(
  request: AuthenticatedRequest,
): Promise<void> {
  await request<void>('/api/v1/couples/me', {
    method: 'DELETE',
  });
}
