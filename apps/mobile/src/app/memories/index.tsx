import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  ConfirmDialog,
  PageHeader,
  Pill,
  Screen,
} from '@/components/AppChrome';
import { UserAvatar } from '@/components/UserAvatar';
import { usePrototype } from '@/prototype/PrototypeContext';
import type { StatusCard } from '@/prototype/types';
import { colors, fonts, radius, spacing, typeScale } from '@/theme';

const kindLabels = {
  status: '状态卡片',
  capsule: '情感胶囊',
  message: '聊天收藏',
};

const filters = [
  { key: 'all', label: '全部' },
  { key: 'status', label: '状态卡片' },
  { key: 'capsule', label: '情感胶囊' },
  { key: 'favorite', label: '收藏' },
] as const;

type MemoryFilter = (typeof filters)[number]['key'];

export default function CommonMemoriesScreen() {
  const {
    commonMemories,
    removeMemory,
    currentStatusCard,
    partnerStatusCard,
    statusSyncError,
    commonMemorySyncState,
    toggleMemoryFavorite,
  } = usePrototype();
  const [filter, setFilter] = useState<MemoryFilter>('all');
  const [pendingRemoval, setPendingRemoval] = useState<
    (typeof commonMemories)[number] | null
  >(null);
  const activeCards = [partnerStatusCard, currentStatusCard].filter(
    (card): card is StatusCard => card !== null,
  );
  const visibleMemories = useMemo(
    () =>
      commonMemories.filter((entry) => {
        if (filter === 'all') return true;
        if (filter === 'favorite') return entry.favorite;
        return entry.kind === filter;
      }),
    [commonMemories, filter],
  );

  return (
    <Screen>
      <PageHeader
        title="共同回忆"
        subtitle="只收录你们明确共享过的东西"
        right={
          <View style={styles.sharedBadge}>
            <Ionicons name="people-outline" size={15} color={colors.lavenderDark} />
            <Text style={styles.sharedBadgeText}>双方可见</Text>
          </View>
        }
      />

      {statusSyncError || commonMemorySyncState === 'error' ? (
        <View accessibilityRole="alert" style={styles.syncWarning}>
          <Ionicons name="cloud-offline-outline" size={17} color={colors.danger} />
          <Text style={styles.syncWarningText}>
            {statusSyncError ?? '共同回忆暂时没有同步成功，请检查网络后重试。'}
          </Text>
        </View>
      ) : null}

      <View style={styles.activeRow}>
        {activeCards.map((card) => (
          <View key={card.id} style={styles.activeCard}>
            <View style={styles.activeTop}>
              <View style={styles.activeIdentity}>
                <UserAvatar avatarKey={card.ownerAvatarKey} size={26} />
                <Text style={styles.activeOwner}>{card.ownerName}</Text>
              </View>
              <Text style={styles.activeTime}>{card.expiresAt}</Text>
            </View>
            <Text numberOfLines={2} style={styles.activeNote}>{card.note}</Text>
          </View>
        ))}
        {activeCards.length === 0 ? (
          <View style={styles.noActiveCard}>
            <Text style={styles.activeOwner}>现在还没有共享状态</Text>
            <Text style={styles.activeNote}>发布新状态后，你们都会在这里看到。</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.timelineHeader}>
        <Text style={styles.timelineTitle}>一起留下的事</Text>
        <Text style={styles.timelineHint}>任一方都可以移除</Text>
      </View>

      <View style={styles.filterViewport}>
        {filters.map((item) => (
          <Pill
            key={item.key}
            label={item.label}
            selected={filter === item.key}
            onPress={() => setFilter(item.key)}
            testID={`memory-filter-${item.key}`}
          />
        ))}
      </View>

      <View style={styles.timeline}>
        {visibleMemories.map((entry, index) => (
          <View key={entry.id} style={styles.memoryRow}>
            <View style={styles.rail}>
              <View style={[styles.memoryIcon, { backgroundColor: entry.tint }]}>
                <Ionicons
                  name={entry.icon as keyof typeof Ionicons.glyphMap}
                  size={18}
                  color={colors.lavenderDark}
                />
              </View>
              {index < visibleMemories.length - 1 ? <View style={styles.line} /> : null}
            </View>
            <View style={styles.memoryCopy}>
              <View style={styles.memoryMeta}>
                <Text style={styles.memoryKind}>{kindLabels[entry.kind]}</Text>
                <Text style={styles.memoryDate}>{entry.date}</Text>
              </View>
              <Text style={styles.memoryTitle}>{entry.title}</Text>
              <Text style={styles.memoryBody}>{entry.body}</Text>
              <View style={styles.memoryFooter}>
                <Text style={styles.memoryOwner}>来自 {entry.ownerName}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    entry.favorite ? `取消收藏${entry.title}` : `收藏${entry.title}`
                  }
                  onPress={() => void toggleMemoryFavorite(entry)}
                  style={styles.favoriteButton}
                >
                  <Ionicons
                    name={entry.favorite ? 'star' : 'star-outline'}
                    size={17}
                    color={entry.favorite ? '#D49A34' : colors.inkSoft}
                  />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`移除${entry.title}`}
                  onPress={() => setPendingRemoval(entry)}
                  style={styles.removeButton}
                >
                  <Ionicons name="trash-outline" size={15} color={colors.inkSoft} />
                  <Text style={styles.removeText}>移除回忆</Text>
                </Pressable>
              </View>
            </View>
          </View>
        ))}
      </View>

      {visibleMemories.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="images-outline" size={30} color={colors.lavenderDark} />
          <Text style={styles.emptyTitle}>
            {filter === 'favorite' ? '还没有收藏的回忆' : '还没有共同回忆'}
          </Text>
          <Text style={styles.emptyBody}>
            {filter === 'favorite'
              ? '在 TA 的聊天里点亮收藏，或直接收藏一条回忆。'
              : '发布一张状态卡片，或给 TA 发送一枚情感胶囊。'}
          </Text>
        </View>
      ) : null}

      <ConfirmDialog
        visible={pendingRemoval !== null}
        title="确认移除这条共同回忆？"
        body="这只会把它从双方的共同回忆中移除，不会删除原始消息或状态。"
        confirmLabel="确认移除"
        onCancel={() => setPendingRemoval(null)}
        onConfirm={() => {
          const entry = pendingRemoval;
          setPendingRemoval(null);
          if (entry) void removeMemory(entry);
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  sharedBadge: {
    minHeight: 32,
    borderRadius: 16,
    paddingHorizontal: spacing.x2,
    backgroundColor: colors.lavenderPale,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  sharedBadgeText: {
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 9,
    fontWeight: '600',
  },
  activeRow: {
    flexDirection: 'row',
    gap: spacing.x2,
  },
  activeCard: {
    flex: 1,
    minHeight: 104,
    borderRadius: 20,
    padding: spacing.x3,
    backgroundColor: 'rgba(255,255,255,0.67)',
    gap: spacing.x2,
  },
  noActiveCard: {
    flex: 1,
    minHeight: 104,
    borderRadius: 20,
    padding: spacing.x3,
    backgroundColor: 'rgba(255,255,255,0.5)',
    justifyContent: 'center',
    gap: spacing.x2,
  },
  syncWarning: {
    borderRadius: 18,
    backgroundColor: 'rgba(255,230,234,0.86)',
    minHeight: 44,
    paddingHorizontal: spacing.x3,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
  },
  syncWarningText: {
    flex: 1,
    color: colors.danger,
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 17,
  },
  activeTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.x1,
  },
  activeIdentity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  activeOwner: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '700',
  },
  activeTime: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 9,
  },
  activeNote: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 17,
  },
  timelineHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
  },
  timelineTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    ...typeScale.title,
  },
  timelineHint: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
  },
  timeline: {
    gap: 0,
  },
  filterViewport: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.x2,
    alignItems: 'center',
    minHeight: 40,
  },
  memoryRow: {
    flexDirection: 'row',
    gap: spacing.x3,
  },
  rail: {
    width: 42,
    alignItems: 'center',
  },
  memoryIcon: {
    width: 42,
    height: 42,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  line: {
    width: 1,
    flex: 1,
    minHeight: 28,
    backgroundColor: 'rgba(94,94,153,0.16)',
  },
  memoryCopy: {
    flex: 1,
    paddingBottom: spacing.x5,
    gap: spacing.x1,
  },
  memoryMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  memoryKind: {
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 10,
    fontWeight: '700',
  },
  memoryDate: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 9,
  },
  memoryTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 17,
    lineHeight: 24,
    fontWeight: '700',
  },
  memoryBody: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 21,
    padding: spacing.x3,
    borderRadius: radius.medium,
    backgroundColor: 'rgba(255,255,255,0.64)',
  },
  memoryFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.x1,
  },
  favoriteButton: {
    width: 36,
    minHeight: 36,
    marginLeft: 'auto',
    alignItems: 'center',
    justifyContent: 'center',
  },
  memoryOwner: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 9,
  },
  removeButton: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  removeText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 9,
  },
  empty: {
    alignItems: 'center',
    gap: spacing.x2,
    paddingVertical: spacing.x8,
  },
  emptyTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    ...typeScale.subtitle,
  },
  emptyBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.small,
    textAlign: 'center',
  },
});
