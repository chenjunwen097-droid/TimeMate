import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  ConfirmDialog,
  PageHeader,
  Pill,
  Screen,
} from '@/components/AppChrome';
import { usePrototype } from '@/prototype/PrototypeContext';
import type { MemoryEntry } from '@/prototype/types';
import { colors, fonts, radius, spacing, typeScale } from '@/theme';

function isImageMessageMemory(entry: MemoryEntry): boolean {
  if (entry.kind !== 'message' || !entry.media) return false;
  const url =
    typeof entry.media.url === 'string' && entry.media.url.length > 0
      ? entry.media.url
      : null;
  if (!url) return false;
  const contentType =
    typeof entry.media.content_type === 'string' ? entry.media.content_type : '';
  return contentType.startsWith('image/') || entry.title.includes('图片');
}

function shouldShowMemoryBody(entry: MemoryEntry): boolean {
  const body = entry.body.trim();
  if (body.length === 0) return false;
  if (!isImageMessageMemory(entry)) return true;
  const fileName =
    typeof entry.media?.file_name === 'string' ? entry.media.file_name.trim() : '';
  if (fileName && body === fileName) return false;
  return !/^[\d_-]+\.(?:jpe?g|png|webp|gif|heic|heif)$/i.test(body);
}

function formatMediaSize(sizeBytes: number): string {
  if (sizeBytes < 1024) return `${sizeBytes} B`;
  if (sizeBytes < 1024 * 1024) return `${Math.max(1, Math.round(sizeBytes / 1024))} KB`;
  return `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDurationSeconds(durationMs: number): string {
  return `${Math.max(1, Math.round(durationMs / 1000))} 秒`;
}

function renderMemoryMedia(entry: MemoryEntry) {
  const media = entry.media;
  if (!media) return null;

  const url = typeof media.url === 'string' && media.url.length > 0 ? media.url : null;
  const contentType =
    typeof media.content_type === 'string' ? media.content_type : '';
  const fileName =
    typeof media.file_name === 'string' && media.file_name.length > 0
      ? media.file_name
      : null;
  const sizeBytes =
    typeof media.size_bytes === 'number' && Number.isFinite(media.size_bytes)
      ? media.size_bytes
      : null;
  const durationMs =
    typeof media.duration_ms === 'number' && Number.isFinite(media.duration_ms)
      ? media.duration_ms
      : null;

  if (entry.kind === 'status' && url) {
    return (
      <Image
        source={{ uri: url }}
        accessibilityLabel={`${entry.title}照片`}
        style={styles.memoryPhoto}
        resizeMode="cover"
      />
    );
  }

  if (entry.kind !== 'message') return null;

  if (isImageMessageMemory(entry) && url) {
    return (
      <Image
        source={{ uri: url }}
        accessibilityLabel={`${entry.title}预览`}
        style={styles.memoryPhoto}
        resizeMode="cover"
      />
    );
  }

  if (contentType.startsWith('video/') || entry.title.includes('视频')) {
    return (
      <View
        accessibilityLabel={`${entry.title}预览`}
        style={styles.attachmentPreview}
      >
        <View style={styles.attachmentIconWrap}>
          <Ionicons name="videocam-outline" size={18} color={colors.lavenderDark} />
        </View>
        <View style={styles.attachmentTextWrap}>
          <Text numberOfLines={1} style={styles.attachmentTitle}>
            {fileName ?? '视频附件'}
          </Text>
          {durationMs !== null ? (
            <Text style={styles.attachmentMeta}>{formatDurationSeconds(durationMs)}</Text>
          ) : null}
        </View>
      </View>
    );
  }

  if (contentType.startsWith('audio/') || entry.title.includes('语音')) {
    return (
      <View
        accessibilityLabel={`${entry.title}预览`}
        style={styles.attachmentPreview}
      >
        <View style={styles.attachmentIconWrap}>
          <Ionicons name="mic-outline" size={18} color={colors.lavenderDark} />
        </View>
        <View style={styles.attachmentTextWrap}>
          <Text style={styles.attachmentTitle}>
            {durationMs !== null
              ? `语音 ${formatDurationSeconds(durationMs)}`
              : '语音消息'}
          </Text>
        </View>
      </View>
    );
  }

  if (url || fileName) {
    return (
      <View
        accessibilityLabel={`${entry.title}预览`}
        style={styles.attachmentPreview}
      >
        <View style={styles.attachmentIconWrap}>
          <Ionicons name="document-outline" size={18} color={colors.lavenderDark} />
        </View>
        <View style={styles.attachmentTextWrap}>
          <Text numberOfLines={1} style={styles.attachmentTitle}>
            {fileName ?? '文件附件'}
          </Text>
          {sizeBytes !== null ? (
            <Text style={styles.attachmentMeta}>{formatMediaSize(sizeBytes)}</Text>
          ) : null}
        </View>
      </View>
    );
  }

  return null;
}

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
    statusSyncError,
    commonMemorySyncState,
    toggleMemoryFavorite,
  } = usePrototype();
  const [filter, setFilter] = useState<MemoryFilter>('all');
  const [pendingRemoval, setPendingRemoval] = useState<
    (typeof commonMemories)[number] | null
  >(null);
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
              {shouldShowMemoryBody(entry) ? (
                <Text style={styles.memoryBody}>{entry.body}</Text>
              ) : null}
              {renderMemoryMedia(entry)}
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
  syncWarning: {
    borderRadius: 14,
    backgroundColor: 'rgba(224,122,122,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(224,122,122,0.34)',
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
    backgroundColor: colors.line,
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
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  memoryPhoto: {
    width: '100%',
    height: 176,
    borderRadius: radius.medium,
    backgroundColor: colors.surfaceRaised,
  },
  attachmentPreview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
    padding: spacing.x3,
    borderRadius: radius.medium,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  attachmentIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: colors.lavenderPale,
    alignItems: 'center',
    justifyContent: 'center',
  },
  attachmentTextWrap: {
    flex: 1,
    gap: 2,
  },
  attachmentTitle: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '600',
  },
  attachmentMeta: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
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
