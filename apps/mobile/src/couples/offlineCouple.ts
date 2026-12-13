import type { Couple } from '@/api/couples';

export interface CachedCouple {
  userId: string;
  couple: Couple;
}

/** I18: offline cold start may enter as paired only with own cached couple. */
export function resolveOfflineCouple(
  cached: CachedCouple | null | undefined,
  userId: string | null | undefined,
): Couple | null {
  if (!cached || !userId || cached.userId !== userId) return null;
  return cached.couple;
}
