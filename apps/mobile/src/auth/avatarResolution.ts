import type { CoupleInfo } from '../contracts/api';

/**
 * Avatar download URLs are presigned for 120s server-side. A resolved URL
 * must not be treated as permanent: once it is older than the refresh
 * threshold it is re-resolved (on foreground / next resolve pass) instead
 * of being handed to <Image> as a dead link.
 */
export const AVATAR_URL_TTL_MS = 120_000;
export const AVATAR_URL_REFRESH_AFTER_MS = 90_000;

export function isAvatarUrlStale(resolvedAt: number | null, now: number): boolean {
  if (resolvedAt === null) return true;
  return now - resolvedAt >= AVATAR_URL_REFRESH_AFTER_MS;
}

/**
 * Write a resolved partner avatar URL into couple state, but only when the
 * couple still points at the same partner with the same avatarKey. A slow
 * resolution landing after unbind, account switch, or an avatar change is
 * dropped instead of串号 into the new state.
 */
export function applyPartnerAvatarUrl(
  couple: CoupleInfo | null,
  partnerId: string,
  avatarKey: string,
  url: string,
): CoupleInfo | null {
  if (!couple) return null;
  if (couple.partnerId !== partnerId || couple.partnerAvatarKey !== avatarKey) {
    return couple;
  }
  if (couple.partnerAvatarUrl === url) return couple;
  return { ...couple, partnerAvatarUrl: url };
}
