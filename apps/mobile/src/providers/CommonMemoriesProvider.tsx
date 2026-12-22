import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  aggregateCommonMemories,
  createDemoFavoriteMessages,
  getCommonMemoriesStats,
  markFavoriteMessageRemovedFromMemories,
  type CommonMemoriesStats,
  type FavoriteMessageInput,
  type MemoryItem,
} from '../state/commonMemories';
import { getConfiguredAuthClient } from '../auth/authClient';
import { useAuth } from './AuthProvider';
import { useCapsules } from './CapsuleProvider';
import { usePartnerChat } from './PartnerChatProvider';
import { useStatusCards } from './StatusCardProvider';

export interface CommonMemoriesContextValue {
  items: MemoryItem[];
  stats: CommonMemoriesStats;
  favoriteMessages: FavoriteMessageInput[];
  removeFromMemories: (memoryItem: MemoryItem) => Promise<boolean>;
  removalError: string | null;
}

const CommonMemoriesContext = createContext<CommonMemoriesContextValue | null>(null);

export interface CommonMemoriesProviderProps {
  children: ReactNode;
}

export function CommonMemoriesProvider({ children }: CommonMemoriesProviderProps) {
  const { user, tier } = useAuth();
  const { myCard, partnerCard } = useStatusCards();
  const { capsules } = useCapsules();
  const { messages: partnerMessages, partnerName, viewerId } = usePartnerChat();

  const [demoFavorites, setDemoFavorites] = useState<FavoriteMessageInput[]>(() =>
    tier === 'guest' ? createDemoFavoriteMessages() : [],
  );
  const [removedMemoryIds, setRemovedMemoryIds] = useState<Record<string, string>>({});
  const [removalError, setRemovalError] = useState<string | null>(null);

  useEffect(() => {
    setRemovedMemoryIds({});
    setRemovalError(null);
    setDemoFavorites(tier === 'guest' ? createDemoFavoriteMessages() : []);
    if (!user) return;
    // Removals are persisted per user on the server so they survive
    // restarts and devices; load them for the signed-in account.
    const apiClient = getConfiguredAuthClient()?.apiClient;
    if (!apiClient) return;
    let cancelled = false;
    void apiClient
      .request<Array<{ memory_key: string; removed_at: number }>>({
        method: 'GET',
        path: '/api/v1/me/memory-removals',
      })
      .then((rows) => {
        if (cancelled) return;
        // Merge, never replace: a removal confirmed while this GET was
        // in flight must not be wiped by the older snapshot.
        setRemovedMemoryIds((prev) => ({
          ...Object.fromEntries(
            rows.map((r) => [r.memory_key, new Date(r.removed_at * 1000).toISOString()]),
          ),
          ...prev,
        }));
      })
      .catch(() => {
        if (!cancelled) {
          setRemovalError('已移除的回忆暂时没同步下来，重启后可能还会出现。');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id, tier]);

  // For paired accounts, derive favorites directly from the live shared partner chat timeline
  // so favoriting a message immediately reflects in Common Memories and persists across restarts.
  const favoriteMessages = useMemo<FavoriteMessageInput[]>(() => {
    if (tier === 'guest') {
      return demoFavorites;
    }
    return partnerMessages
      .filter((m) => m.favoriteAt && !m.recalledAt && (m.content ?? '').trim().length > 0)
      .map((m) => ({
        id: m.id,
        senderLabel: m.senderId === viewerId ? '我' : partnerName,
        content: (m.content ?? '').trim(),
        createdAt: m.createdAt,
        favoriteAt: m.favoriteAt,
        memoryRemovedAt: removedMemoryIds[`favorite_message:${m.id}`] ?? null,
      }));
  }, [tier, demoFavorites, partnerMessages, viewerId, partnerName, removedMemoryIds]);

  const items = useMemo(() => {
    const statusCards = [
      ...(myCard ? [{ card: myCard, authorLabel: '我' }] : []),
      ...(partnerCard ? [{ card: partnerCard, authorLabel: 'TA' }] : []),
    ];
    return aggregateCommonMemories({
      statusCards,
      capsules,
      favoriteMessages,
      removedMemoryIds,
    });
  }, [myCard, partnerCard, capsules, favoriteMessages, removedMemoryIds]);

  const stats = useMemo(() => getCommonMemoriesStats(items), [items]);

  /**
   * Non-destructive removal (`memory_removed_at`):
   * Hides the item from the Common Memories timeline ONLY; never deletes
   * the underlying chat message, status card, or capsule.
   */
  const removeFromMemories = useCallback(
    async (memoryItem: MemoryItem): Promise<boolean> => {
      const nowIso = new Date().toISOString();
      if (tier === 'guest' || !user) {
        setRemovedMemoryIds((prev) => ({ ...prev, [memoryItem.id]: nowIso }));
        if (memoryItem.kind === 'favorite_message') {
          setDemoFavorites((prev) =>
            markFavoriteMessageRemovedFromMemories(prev, memoryItem.sourceId, nowIso),
          );
        }
        return true;
      }
      const apiClient = getConfiguredAuthClient()?.apiClient;
      if (!apiClient) {
        setRemovalError('还没有连接服务器，这条回忆没有移除。');
        return false;
      }
      try {
        // Wait for the server: hiding locally first would resurrect the
        // item on restart if the write never landed.
        await apiClient.request({
          method: 'POST',
          path: '/api/v1/me/memory-removals',
          body: { memory_key: memoryItem.id },
        });
      } catch {
        setRemovalError('移除没有同步成功，这条回忆还留着，请检查网络后重试。');
        return false;
      }
      setRemovalError(null);
      setRemovedMemoryIds((prev) => ({ ...prev, [memoryItem.id]: nowIso }));
      return true;
    },
    [tier, user],
  );

  const value = useMemo<CommonMemoriesContextValue>(
    () => ({
      items,
      stats,
      favoriteMessages,
      removeFromMemories,
      removalError,
    }),
    [items, stats, favoriteMessages, removeFromMemories, removalError],
  );

  return (
    <CommonMemoriesContext.Provider value={value}>{children}</CommonMemoriesContext.Provider>
  );
}

export function useCommonMemories(): CommonMemoriesContextValue {
  const ctx = useContext(CommonMemoriesContext);
  if (!ctx) {
    throw new Error('useCommonMemories must be used inside CommonMemoriesProvider');
  }
  return ctx;
}
