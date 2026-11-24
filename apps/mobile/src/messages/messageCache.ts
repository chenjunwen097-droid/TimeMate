import type { MaMaiApiMessage } from '@/api/mamai';
import type { RealtimeMessage } from '@/messages/transport';

const MAX_CACHED_MESSAGES = 25;

const partnerMessageCache = new Map<string, RealtimeMessage[]>();
let mamaiMessageCache: MaMaiApiMessage[] | null = null;

export function buildPartnerCacheKey(
  userId: string,
  partnerName: string,
): string {
  return `${userId}:${partnerName}`;
}

export function getCachedPartnerMessages(
  cacheKey: string,
): RealtimeMessage[] | null {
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

export function getCachedMaMaiMessages(): MaMaiApiMessage[] | null {
  return mamaiMessageCache;
}

export function setCachedMaMaiMessages(items: MaMaiApiMessage[]): void {
  mamaiMessageCache = items.slice(Math.max(0, items.length - MAX_CACHED_MESSAGES));
}

export function clearMessageCachesForTests(): void {
  partnerMessageCache.clear();
  mamaiMessageCache = null;
}
