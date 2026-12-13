import type { MaMaiApiMessage } from '@/api/mamai';
import type { RealtimeMessage } from '@/messages/transport';

const MAX_CACHED_MESSAGES = 25;

// B7: caches are keyed by account identity, never by nickname or a global
// singleton, so switching accounts on one device cannot leak the previous
// user's MaMai private chat or a previous partner's messages.
const partnerMessageCache = new Map<string, RealtimeMessage[]>();
const mamaiMessageCache = new Map<string, MaMaiApiMessage[]>();

export function buildPartnerCacheKey(
  userId: string | null | undefined,
  coupleId: string | null | undefined,
): string {
  if (!userId || !coupleId) return '';
  return `${userId}:${coupleId}`;
}

export function getCachedPartnerMessages(
  cacheKey: string,
): RealtimeMessage[] | null {
  if (!cacheKey) return null;
  return partnerMessageCache.get(cacheKey) ?? null;
}

export function setCachedPartnerMessages(
  cacheKey: string,
  items: RealtimeMessage[],
): void {
  if (!cacheKey) return;
  partnerMessageCache.set(
    cacheKey,
    items.slice(Math.max(0, items.length - MAX_CACHED_MESSAGES)),
  );
}

export function getCachedMaMaiMessages(
  userId: string | null | undefined,
): MaMaiApiMessage[] | null {
  if (!userId) return null;
  return mamaiMessageCache.get(userId) ?? null;
}

export function setCachedMaMaiMessages(
  userId: string | null | undefined,
  items: MaMaiApiMessage[],
): void {
  if (!userId) return;
  mamaiMessageCache.set(
    userId,
    items.slice(Math.max(0, items.length - MAX_CACHED_MESSAGES)),
  );
}

/** Logout / account switch: drop every cached conversation. */
export function clearMessageCaches(): void {
  partnerMessageCache.clear();
  mamaiMessageCache.clear();
}

export function clearMessageCachesForTests(): void {
  clearMessageCaches();
}
