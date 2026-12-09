import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  ConfirmDialog,
  PageHeader,
  Pill,
  Screen,
} from '@/components/AppChrome';
import { EmotionIcon } from '@/components/EmotionIcon';
import { AdaptiveStatusPhoto } from '@/components/AdaptiveStatusPhoto';
import {
  CapsuleMiniArtifact,
  ChatFavoriteMiniArtifact,
  PolaroidMiniArtifact,
  SunsetScene,
} from '@/components/Illustrations';
import { UserAvatar } from '@/components/UserAvatar';
import { useVoicePlayback } from '@/messages/useVoicePlayback';
import { usePrototype } from '@/prototype/PrototypeContext';
import { resolveEmotion } from '@/prototype/fixtures';
import type { MemoryEntry } from '@/prototype/types';
import { fonts, radius, spacing, type ThemeColors, typeScale } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';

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

function renderMemoryMedia(
  entry: MemoryEntry,
  options: {
    playingAudioId: string | null;
    onToggleAudio: (entryId: string, url: string) => void;
    onOpenPhotoFrame: (entry: MemoryEntry, url: string) => void;
    styles: ReturnType<typeof createStyles>;
    themeColors: ThemeColors;
  },
) {
  const { styles, themeColors } = options;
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
      <AdaptiveStatusPhoto
        uri={url}
        accessibilityLabel={`${entry.title}照片`}
        maxHeight={220}
        borderRadius={radius.medium}
      />
    );
  }

  if (entry.kind === 'capsule') {
    if (!url) return null;
    const isPlaying = options.playingAudioId === entry.id;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`播放${entry.title}原声`}
        accessibilityState={{ selected: isPlaying }}
        onPress={() => options.onToggleAudio(entry.id, url)}
        style={({ pressed }) => [
          styles.voiceMemoryBar,
          isPlaying && styles.voiceMemoryBarActive,
          pressed && styles.pressed,
        ]}
      >
        <View style={styles.voicePlayCircle}>
          <Ionicons
            name={isPlaying ? 'pause' : 'play'}
            size={15}
            color={themeColors.amberOn}
          />
        </View>
        <View style={styles.voiceTextWrap}>
          <Text style={styles.attachmentTitle}>
            {durationMs !== null
              ? `胶囊原声 · ${formatDurationSeconds(durationMs)}`
              : '胶囊原声'}
          </Text>
          <Text style={styles.attachmentMeta}>
            {isPlaying ? '正在播放…' : '轻点收听当时留下的语音'}
          </Text>
        </View>
      </Pressable>
    );
  }

  if (entry.kind !== 'message') return null;

  if (isImageMessageMemory(entry) && url) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`放大查看${entry.title}`}
        onPress={() => options.onOpenPhotoFrame(entry, url)}
        style={({ pressed }) => [styles.photoPressable, pressed && styles.pressed]}
      >
        <Image
          source={{ uri: url }}
          accessibilityLabel={`${entry.title}预览`}
          style={styles.memoryPhoto}
          resizeMode="cover"
        />
        <View style={styles.photoZoomBadge}>
          <Ionicons name="expand-outline" size={13} color={themeColors.white} />
        </View>
      </Pressable>
    );
  }

  if (contentType.startsWith('video/') || entry.title.includes('视频')) {
    return (
      <View
        accessibilityLabel={`${entry.title}预览`}
        style={styles.attachmentPreview}
      >
        <View style={styles.attachmentIconWrap}>
          <Ionicons name="videocam-outline" size={18} color={themeColors.amberAccentText} />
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
    const durationLabel =
      durationMs !== null ? `语音 ${formatDurationSeconds(durationMs)}` : '语音消息';
    if (!url) {
      return (
        <View
          accessibilityLabel={`${entry.title}预览`}
          style={styles.attachmentPreview}
        >
          <View style={styles.attachmentIconWrap}>
            <Ionicons name="mic-outline" size={18} color={themeColors.amberAccentText} />
          </View>
          <View style={styles.attachmentTextWrap}>
            <Text style={styles.attachmentTitle}>{durationLabel}</Text>
          </View>
        </View>
      );
    }
    const isPlaying = options.playingAudioId === entry.id;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${entry.title}预览`}
        accessibilityState={{ selected: isPlaying }}
        onPress={() => options.onToggleAudio(entry.id, url)}
        style={({ pressed }) => [
          styles.voiceMemoryBar,
          isPlaying && styles.voiceMemoryBarActive,
          pressed && styles.pressed,
        ]}
      >
        <View style={styles.voicePlayCircle}>
          <Ionicons
            name={isPlaying ? 'pause' : 'play'}
            size={15}
            color={themeColors.amberOn}
          />
        </View>
        <View style={styles.voiceTextWrap}>
          <Text style={styles.attachmentTitle}>{durationLabel}</Text>
          <Text style={styles.attachmentMeta}>
            {isPlaying ? '正在播放…' : '轻点播放语音'}
          </Text>
        </View>
      </Pressable>
    );
  }

  if (url || fileName) {
    return (
      <View
        accessibilityLabel={`${entry.title}预览`}
        style={styles.attachmentPreview}
      >
        <View style={styles.attachmentIconWrap}>
          <Ionicons name="document-outline" size={18} color={themeColors.amberAccentText} />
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
  const { isDark, colors: themeColors } = useTheme();
  const styles = useMemo(() => createStyles(themeColors, isDark), [themeColors, isDark]);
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
  const [selectedStatusMemory, setSelectedStatusMemory] =
    useState<MemoryEntry | null>(null);
  const [framedPhoto, setFramedPhoto] = useState<{
    entry: MemoryEntry;
    url: string;
  } | null>(null);
  const { player: voicePlayer, status: voiceStatus } = useVoicePlayback();
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const effectivePlayingAudioId = voiceStatus.didJustFinish
    ? null
    : playingAudioId;

  const toggleAudioPlayback = (entryId: string, url: string) => {
    if (effectivePlayingAudioId === entryId) {
      if (voiceStatus.playing) {
        voicePlayer.pause();
        setPlayingAudioId(null);
      } else {
        voicePlayer.play();
        setPlayingAudioId(entryId);
      }
      return;
    }
    voicePlayer.replace(url);
    voicePlayer.play();
    setPlayingAudioId(entryId);
  };

  const visibleMemories = useMemo(
    () =>
      commonMemories.filter((entry) => {
        if (filter === 'all') return true;
        if (filter === 'favorite') return entry.favorite;
        return entry.kind === filter;
      }),
    [commonMemories, filter],
  );

  const selectedStatusEmotion = selectedStatusMemory
    ? resolveEmotion(selectedStatusMemory.emotion)
    : null;
  const selectedStatusPhotoUrl =
    selectedStatusMemory &&
    typeof selectedStatusMemory.media?.url === 'string' &&
    selectedStatusMemory.media.url.length > 0
      ? selectedStatusMemory.media.url
      : null;

  return (
    <Screen silkBackdrop>
      <PageHeader
        title="共同回忆"
        subtitle="只收录你们明确共享过的东西"
        right={
          <View style={styles.sharedBadge}>
            <Ionicons name="people-outline" size={15} color={themeColors.amberAccentText} />
            <Text style={styles.sharedBadgeText}>双方可见</Text>
          </View>
        }
      />

      {statusSyncError || commonMemorySyncState === 'error' ? (
        <View accessibilityRole="alert" style={styles.syncWarning}>
          <Ionicons name="cloud-offline-outline" size={17} color={themeColors.danger} />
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
        {visibleMemories.map((entry, index) => {
          const mediaBlock = renderMemoryMedia(entry, {
            playingAudioId: effectivePlayingAudioId,
            onToggleAudio: toggleAudioPlayback,
            onOpenPhotoFrame: (targetEntry, url) =>
              setFramedPhoto({ entry: targetEntry, url }),
            styles,
            themeColors,
          });
          return (
            <View key={entry.id} style={styles.memoryRow}>
              <View style={styles.rail}>
                <View style={styles.memoryArtifactSlot}>
                  {entry.kind === 'status' ? (
                    <PolaroidMiniArtifact />
                  ) : entry.kind === 'capsule' ? (
                    <CapsuleMiniArtifact />
                  ) : (
                    <ChatFavoriteMiniArtifact />
                  )}
                </View>
                {index < visibleMemories.length - 1 ? <View style={styles.line} /> : null}
              </View>
              <View style={styles.memoryCopy}>
                <View style={styles.memoryMeta}>
                  <Text style={styles.memoryKind}>{kindLabels[entry.kind]}</Text>
                  <Text style={styles.memoryDate}>{entry.date}</Text>
                </View>
                <Text style={styles.memoryTitle}>{entry.title}</Text>
                {entry.kind === 'status' ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`查看${entry.title}详情`}
                    onPress={() => setSelectedStatusMemory(entry)}
                    style={({ pressed }) => [
                      styles.statusClickableArea,
                      pressed && styles.pressed,
                    ]}
                  >
                    {shouldShowMemoryBody(entry) ? (
                      <Text style={styles.memoryBody}>{entry.body}</Text>
                    ) : null}
                    {mediaBlock}
                  </Pressable>
                ) : (
                  <>
                    {shouldShowMemoryBody(entry) ? (
                      <Text style={styles.memoryBody}>{entry.body}</Text>
                    ) : null}
                    {mediaBlock}
                  </>
                )}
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
                      color={entry.favorite ? '#D49A34' : themeColors.inkSoft}
                    />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`移除${entry.title}`}
                    onPress={() => setPendingRemoval(entry)}
                    style={styles.removeButton}
                  >
                    <Ionicons name="trash-outline" size={15} color={themeColors.inkSoft} />
                    <Text style={styles.removeText}>移除回忆</Text>
                  </Pressable>
                </View>
              </View>
            </View>
          );
        })}
      </View>

      {visibleMemories.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="images-outline" size={30} color={themeColors.amberAccentText} />
          <Text style={styles.emptyTitle}>
            {filter === 'favorite' ? '还没有收藏的回忆' : '还没有共同回忆'}
          </Text>
          <Text style={styles.emptyBody}>
            {filter === 'favorite'
              ? '在 TA 的聊天里点亮收藏，或直接收藏一条回忆'
              : '发布一张状态卡片，或给 TA 发送一枚情感胶囊'}
          </Text>
        </View>
      ) : null}

      <Modal
        visible={selectedStatusMemory !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedStatusMemory(null)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable
            accessibilityLabel="关闭状态卡片背景"
            onPress={() => setSelectedStatusMemory(null)}
            style={StyleSheet.absoluteFill}
          />
          {selectedStatusMemory && selectedStatusEmotion ? (
            <View
              accessibilityLabel="状态卡片详情弹窗"
              style={styles.showcaseWrap}
            >
              <View style={styles.showcaseCard}>
                <View style={styles.showcaseTape} />
                <Pressable
                  accessibilityLabel="收起状态卡片"
                  accessibilityRole="button"
                  hitSlop={8}
                  onPress={() => setSelectedStatusMemory(null)}
                  style={({ pressed }) => [
                    styles.showcaseDismissIcon,
                    pressed && styles.pressed,
                  ]}
                >
                  <Ionicons name="close" size={18} color={themeColors.diaryInkSoft} />
                </Pressable>
                {selectedStatusMemory.hasPhoto ? (
                  selectedStatusPhotoUrl ? (
                    <AdaptiveStatusPhoto
                      accessibilityLabel="状态卡片大图"
                      uri={selectedStatusPhotoUrl}
                      maxHeight={340}
                      borderRadius={18}
                    />
                  ) : (
                    <SunsetScene tall />
                  )
                ) : (
                  <View
                    style={[
                      styles.showcaseNoPhoto,
                      { backgroundColor: selectedStatusEmotion.tint },
                    ]}
                  >
                    <EmotionIcon
                      emotionKey={selectedStatusEmotion.key}
                      size={66}
                    />
                    <Text
                      style={[
                        styles.showcaseNoPhotoText,
                        { color: selectedStatusEmotion.color },
                      ]}
                    >
                      {selectedStatusEmotion.label}
                    </Text>
                  </View>
                )}
                <View style={styles.showcaseCopy}>
                  <View style={styles.showcaseBadges}>
                    <View
                      style={[
                        styles.showcaseEmotionBadge,
                        { backgroundColor: selectedStatusEmotion.tint },
                      ]}
                    >
                      <EmotionIcon
                        emotionKey={selectedStatusEmotion.key}
                        size={17}
                      />
                      <Text
                        style={[
                          styles.showcaseEmotionText,
                          { color: selectedStatusEmotion.color },
                        ]}
                      >
                        {selectedStatusEmotion.label}
                      </Text>
                    </View>
                    <Text style={styles.showcaseExpiry}>
                      {selectedStatusMemory.date}
                    </Text>
                  </View>
                  <Text style={styles.showcaseNote}>
                    {selectedStatusMemory.body || '今天的心情，想让你知道'}
                  </Text>
                  <View style={styles.showcaseSignature}>
                    <UserAvatar
                      avatarKey={selectedStatusMemory.ownerAvatarKey ?? 'lavender'}
                      size={24}
                    />
                    <Text style={styles.showcaseSignatureText}>
                      来自{selectedStatusMemory.ownerName}
                    </Text>
                  </View>
                </View>
              </View>
              <Pressable
                accessibilityLabel="关闭状态卡片"
                accessibilityRole="button"
                onPress={() => setSelectedStatusMemory(null)}
                style={({ pressed }) => [
                  styles.showcaseCloseButton,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.showcaseCloseText}>关闭</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      </Modal>

      <Modal
        visible={framedPhoto !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setFramedPhoto(null)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable
            accessibilityLabel="关闭相框背景"
            onPress={() => setFramedPhoto(null)}
            style={StyleSheet.absoluteFill}
          />
          {framedPhoto ? (
            <View
              accessibilityLabel="聊天图片相框弹窗"
              style={styles.photoFrameCard}
            >
              <View style={styles.photoFrameHeader}>
                <View style={styles.photoFrameBadge}>
                  <Ionicons name="images-outline" size={14} color={themeColors.amberAccentText} />
                  <Text style={styles.photoFrameBadgeText}>珍藏瞬间</Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="关闭相框"
                  onPress={() => setFramedPhoto(null)}
                  style={({ pressed }) => [
                    styles.photoFrameCloseBtn,
                    pressed && styles.pressed,
                  ]}
                >
                  <Ionicons name="close" size={18} color={themeColors.ink} />
                </Pressable>
              </View>
              <View style={styles.photoFrameMat}>
                <Image
                  accessibilityLabel="相框放大图片"
                  source={{ uri: framedPhoto.url }}
                  style={styles.photoFrameImage}
                  resizeMode="contain"
                />
              </View>
              <View style={styles.photoFramePlaque}>
                <Text style={styles.photoFrameMeta}>
                  来自 {framedPhoto.entry.ownerName} · {framedPhoto.entry.date}
                </Text>
                {shouldShowMemoryBody(framedPhoto.entry) ? (
                  <Text style={styles.photoFrameCaption}>
                    {framedPhoto.entry.body}
                  </Text>
                ) : null}
              </View>
            </View>
          ) : null}
        </View>
      </Modal>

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

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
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
    color: colors.amberAccentText,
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
  memoryArtifactSlot: {
    width: 44,
    height: 48,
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
    color: colors.amberAccentText,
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
  statusClickableArea: {
    gap: spacing.x2,
  },
  memoryBody: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 21,
    padding: spacing.x3,
    borderRadius: radius.medium,
    backgroundColor: colors.glassSurface,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassHighlight,
  },
  photoPressable: {
    position: 'relative',
  },
  photoZoomBadge: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(22, 20, 18, 0.72)',
    borderWidth: 1,
    borderColor: colors.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  memoryPhoto: {
    width: '100%',
    height: 176,
    borderRadius: radius.medium,
    backgroundColor: '#1E1814',
  },
  attachmentPreview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
    padding: spacing.x3,
    borderRadius: radius.medium,
    backgroundColor: colors.glassSurface,
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  voiceMemoryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x3,
    padding: spacing.x3,
    borderRadius: radius.medium,
    backgroundColor: colors.glassSurface,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassHighlight,
  },
  voiceMemoryBarActive: {
    backgroundColor: colors.glassBubbleMine,
    borderColor: 'rgba(232, 179, 115, 0.45)',
  },
  voicePlayCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.amber,
    alignItems: 'center',
    justifyContent: 'center',
  },
  voiceTextWrap: {
    flex: 1,
    gap: 2,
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
  modalBackdrop: {
    flex: 1,
    backgroundColor: isDark ? 'rgba(12, 10, 9, 0.78)' : 'rgba(73, 52, 38, 0.42)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.x5,
  },
  showcaseWrap: {
    width: '100%',
    maxWidth: 360,
    gap: spacing.x4,
  },
  showcaseCard: {
    borderRadius: 26,
    backgroundColor: colors.diaryPaper,
    borderWidth: 1,
    borderColor: colors.diaryPaperEdge,
    padding: spacing.x4,
    gap: spacing.x4,
    shadowColor: '#000000',
    shadowOpacity: 0.4,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 14 },
    elevation: 9,
  },
  showcaseTape: {
    position: 'absolute',
    width: 74,
    height: 22,
    borderRadius: 4,
    backgroundColor: 'rgba(221, 161, 94, 0.62)',
    top: -10,
    alignSelf: 'center',
    transform: [{ rotate: '4deg' }],
    zIndex: 2,
  },
  showcaseDismissIcon: {
    position: 'absolute',
    top: spacing.x3,
    right: spacing.x3,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(244, 236, 224, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 3,
  },
  showcasePhoto: {
    width: '100%',
    height: 280,
    borderRadius: 18,
    backgroundColor: '#1E1814',
  },
  showcaseNoPhoto: {
    height: 240,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
  },
  showcaseNoPhotoText: {
    fontFamily: fonts.display,
    fontSize: 22,
    fontWeight: '700',
  },
  showcaseCopy: {
    paddingHorizontal: spacing.x1,
    paddingBottom: spacing.x1,
    gap: spacing.x3,
  },
  showcaseBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.x2,
  },
  showcaseEmotionBadge: {
    borderRadius: 999,
    paddingHorizontal: spacing.x3,
    minHeight: 30,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x1,
  },
  showcaseEmotionText: {
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
  },
  showcaseExpiry: {
    color: colors.diaryInkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
  },
  showcaseNote: {
    color: colors.diaryInk,
    fontFamily: fonts.display,
    fontSize: 19,
    lineHeight: 28,
    fontWeight: '600',
  },
  showcaseSignature: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x1,
  },
  showcaseSignatureText: {
    color: colors.diaryInkSoft,
    fontFamily: fonts.body,
    ...typeScale.small,
  },
  showcaseCloseButton: {
    height: 48,
    minHeight: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.warmBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  showcaseCloseText: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    fontWeight: '700',
  },
  photoFrameCard: {
    width: '100%',
    maxWidth: 368,
    borderRadius: 24,
    backgroundColor: colors.glassSurfaceStrong,
    borderWidth: 1,
    borderColor: 'rgba(232, 179, 115, 0.36)',
    padding: spacing.x4,
    gap: spacing.x3,
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 10,
  },
  photoFrameHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  photoFrameBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.amberSoft,
    paddingHorizontal: spacing.x3,
    paddingVertical: 4,
  },
  photoFrameBadgeText: {
    color: colors.amberAccentText,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '700',
  },
  photoFrameCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoFrameMat: {
    padding: spacing.x2,
    borderRadius: 18,
    backgroundColor: colors.diaryPaper,
    borderWidth: 1.5,
    borderColor: colors.diaryPaperEdge,
  },
  photoFrameImage: {
    width: '100%',
    height: 300,
    borderRadius: 12,
    backgroundColor: '#1E1814',
  },
  photoFramePlaque: {
    gap: 4,
    paddingHorizontal: spacing.x1,
  },
  photoFrameMeta: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
  },
  photoFrameCaption: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 20,
  },
  pressed: {
    opacity: 0.8,
  },
});
