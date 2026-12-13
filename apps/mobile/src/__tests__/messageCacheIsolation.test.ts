import {
  buildPartnerCacheKey,
  clearMessageCaches,
  getCachedMaMaiMessages,
  getCachedPartnerMessages,
  setCachedMaMaiMessages,
  setCachedPartnerMessages,
} from '@/messages/messageCache';

const mamaiItem = (id: string) => ({
  id,
  episode_id: 'ep-1',
  role: 'assistant' as const,
  content: id,
  quick_prompts: [],
  created_at: '2026-12-13T00:00:00Z',
});
const partnerItem = (id: string) => ({
  id,
  couple_id: 'c-1',
  sender_id: 'u-a',
  content: id,
  message_type: 'text' as const,
  created_at: '2026-12-13T00:00:00Z',
});

describe('B7 message cache isolation', () => {
  afterEach(() => clearMessageCaches());

  it('MaMai cache is keyed by userId: B cannot read A', () => {
    setCachedMaMaiMessages('u-a', [mamaiItem('a-secret')]);
    expect(getCachedMaMaiMessages('u-a')?.[0]?.id).toBe('a-secret');
    expect(getCachedMaMaiMessages('u-b')).toBeNull();
    expect(getCachedMaMaiMessages(null)).toBeNull();
    setCachedMaMaiMessages(null, [mamaiItem('anon')]);
    expect(getCachedMaMaiMessages(null)).toBeNull();
  });

  it('partner cache key is userId:coupleId, same nickname different couple does not collide', () => {
    const k1 = buildPartnerCacheKey('u-a', 'couple-1');
    const k2 = buildPartnerCacheKey('u-a', 'couple-2');
    expect(k1).toBe('u-a:couple-1');
    setCachedPartnerMessages(k1, [partnerItem('old-partner')]);
    expect(getCachedPartnerMessages(k2)).toBeNull();
    expect(buildPartnerCacheKey('u-a', '')).toBe('');
    expect(buildPartnerCacheKey('', 'couple-1')).toBe('');
  });

  it('clearMessageCaches (logout) empties both caches', () => {
    setCachedMaMaiMessages('u-a', [mamaiItem('x')]);
    setCachedPartnerMessages(buildPartnerCacheKey('u-a', 'c-1'), [partnerItem('y')]);
    clearMessageCaches();
    expect(getCachedMaMaiMessages('u-a')).toBeNull();
    expect(getCachedPartnerMessages('u-a:c-1')).toBeNull();
  });
});
