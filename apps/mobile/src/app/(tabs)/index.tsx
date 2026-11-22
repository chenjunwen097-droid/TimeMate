import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import {
  ConfirmDialog,
  PrimaryButton,
  Screen,
  SectionTitle,
} from '@/components/AppChrome';
import { EmotionIcon } from '@/components/EmotionIcon';
import {
  CapsuleMiniArtifact,
  DiaryMiniArtifact,
  PolaroidMiniArtifact,
  RelationshipOrbs,
  SandboxMiniArtifact,
  SunsetScene,
} from '@/components/Illustrations';
import { MaMaiAvatar, UserAvatar } from '@/components/UserAvatar';
import { resolveEmotion } from '@/prototype/fixtures';
import type { Emotion, StatusCard } from '@/prototype/types';
import { usePrototype } from '@/prototype/PrototypeContext';
import { colors, fonts, radius, spacing, typeScale } from '@/theme';

const quickEntries = [
  {
    title: '状态卡片',
    subtitle: '贴一张此刻拍立得',
    glow: 'rgba(217, 148, 120, 0.24)',
    route: '/emotion/card' as const,
    renderArtifact: () => <PolaroidMiniArtifact />,
  },
  {
    title: '情感胶囊',
    subtitle: '封存原声与心意',
    glow: 'rgba(221, 161, 94, 0.26)',
    route: '/emotion/capsule' as const,
    renderArtifact: () => <CapsuleMiniArtifact />,
  },
  {
    title: '私密日记',
    subtitle: '暖米信纸钢笔手写',
    glow: 'rgba(123, 181, 159, 0.22)',
    route: '/emotion/diary' as const,
    renderArtifact: () => <DiaryMiniArtifact />,
  },
  {
    title: '关系沙盘',
    subtitle: '看清彼此内心需求',
    glow: 'rgba(133, 158, 192, 0.24)',
    route: '/relationship/sandbox' as const,
    renderArtifact: () => <SandboxMiniArtifact />,
  },
];

export default function HomeScreen() {
  const {
    currentStatusCard,
    partnerStatusCard,
    cancelStatusCard,
    statusSyncError,
    statusSyncState,
  } = usePrototype();
  const { height } = useWindowDimensions();
  const compact = height < 760;
  const [selectedStatusCard, setSelectedStatusCard] = useState<{
    card: StatusCard;
    emotion: Emotion;
  } | null>(null);
  const [confirmingCancelStatus, setConfirmingCancelStatus] = useState(false);
  const [cancellingStatus, setCancellingStatus] = useState(false);
  const [cancelStatusError, setCancelStatusError] = useState<string | null>(null);
  const myEmotion = currentStatusCard
    ? resolveEmotion(currentStatusCard.emotion)
    : null;
  const partnerEmotion = partnerStatusCard
    ? resolveEmotion(partnerStatusCard.emotion)
    : null;
  const visibleStatusCards = [
    partnerStatusCard && partnerEmotion
      ? { card: partnerStatusCard, emotion: partnerEmotion }
      : null,
    currentStatusCard && myEmotion
      ? { card: currentStatusCard, emotion: myEmotion }
      : null,
  ].filter((item): item is NonNullable<typeof item> => item !== null);
  const isSingleStatusCard = visibleStatusCards.length === 1;

  return (
    <Screen
      scroll={false}
      bottomInset={false}
      style={[styles.homeLayout, compact && styles.homeLayoutCompact]}
    >
      <View style={styles.brandRow}>
        <View style={styles.brand}>
          <View
            accessibilityLabel="TimeMate 品牌图标"
            style={styles.brandMark}
          >
            <View style={styles.brandLogoGlow} />
            <View style={[styles.brandMiniBlob, styles.brandMiniBlue]}>
              <View style={styles.brandMiniEye} />
              <View style={styles.brandMiniEye} />
            </View>
            <View style={[styles.brandMiniBlob, styles.brandMiniPeach]}>
              <View style={styles.brandMiniEye} />
              <View style={styles.brandMiniEye} />
            </View>
          </View>
          <View>
            <Text style={styles.brandName}>TimeMate</Text>
            <Text style={styles.brandLine}>在意彼此，也照顾自己</Text>
          </View>
        </View>
        <View style={styles.brandActions}>
          <View style={styles.immersiveSlot}>
            <Ionicons name="bed-outline" size={12} color={colors.amberBright} />
            <Text style={styles.immersiveSlotText}>沉浸房间</Text>
          </View>
          <Pressable
            accessibilityLabel="打开麦麦聊天"
            onPress={() => router.push('/mamai')}
            style={({ pressed }) => [styles.bell, pressed && styles.pressed]}
          >
            <MaMaiAvatar size={28} />
          </Pressable>
        </View>
      </View>

      <View style={[styles.hero, compact && styles.heroCompact]}>
        <LinearGradient
          colors={['rgba(54, 42, 33, 0.84)', 'rgba(29, 24, 20, 0.72)']}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.heroHalo} />
        <View style={styles.heroCopy}>
          <Text style={styles.heroTitle}>今天过得怎么样？</Text>
          <Text numberOfLines={2} style={styles.heroBody}>
            选一张照片和心情，分享你此刻的状态
          </Text>
          <View style={[styles.heroAction, compact && styles.heroActionCompact]}>
            <PrimaryButton
              compact
              icon="create-outline"
              label="写下此刻心情"
              onPress={() => router.push('/emotion/card')}
            />
          </View>
        </View>
        <View style={styles.heroArt}>
          <RelationshipOrbs compact />
        </View>
      </View>

      <View style={styles.statusSection}>
        <View style={styles.statusHeader}>
          <Text style={styles.statusTitle}>你们的状态</Text>
          <Text style={styles.statusHint}>双方可见 · 48 小时后下线</Text>
        </View>
        <View style={styles.statusRow}>
          {visibleStatusCards.map(({ card, emotion }) => (
            <Pressable
              key={card.id}
              accessibilityLabel={`查看${card.ownerName}的状态卡片`}
              accessibilityRole="button"
              onPress={() => {
                setCancelStatusError(null);
                setSelectedStatusCard({ card, emotion });
              }}
              style={({ pressed }) => [
                styles.statusCard,
                compact && styles.statusCardCompact,
                { backgroundColor: emotion.tint },
                pressed && styles.pressed,
              ]}
            >
              {isSingleStatusCard ? (
                <View style={styles.statusCardSingleRow}>
                  <View style={styles.statusCardMain}>
                    <View style={styles.statusCardTop}>
                      <UserAvatar
                        avatarKey={card.ownerAvatarKey}
                        avatarUrl={card.ownerAvatarUrl}
                        size={30}
                      />
                      <View style={styles.statusOwner}>
                        <Text style={styles.statusOwnerName}>{card.ownerName}</Text>
                        <Text style={styles.statusExpiry}>{card.expiresAt}</Text>
                      </View>
                    </View>
                    <View style={styles.statusMood}>
                      <EmotionIcon emotionKey={emotion.key} size={16} />
                      <Text style={[styles.statusMoodText, { color: emotion.color }]}>
                        {emotion.label}
                      </Text>
                    </View>
                    <Text numberOfLines={compact ? 1 : 2} style={styles.statusNote}>
                      {card.note}
                    </Text>
                  </View>
                  {card.photoUrl ? (
                    <Image
                      accessibilityLabel={`${card.ownerName}的状态照片`}
                      source={{ uri: card.photoUrl }}
                      style={[
                        styles.statusPhotoSingle,
                        compact && styles.statusPhotoSingleCompact,
                      ]}
                      resizeMode="cover"
                    />
                  ) : null}
                </View>
              ) : (
                <>
                  <View style={styles.statusCardPairTop}>
                    <View style={styles.statusCardPairLead}>
                      <View style={styles.statusCardTop}>
                        <UserAvatar
                          avatarKey={card.ownerAvatarKey}
                          avatarUrl={card.ownerAvatarUrl}
                          size={26}
                        />
                        <View style={styles.statusOwner}>
                          <Text numberOfLines={1} style={styles.statusOwnerName}>
                            {card.ownerName}
                          </Text>
                          <Text numberOfLines={1} style={styles.statusExpiry}>
                            {card.expiresAt}
                          </Text>
                        </View>
                      </View>
                      <View style={styles.statusMood}>
                        <EmotionIcon emotionKey={emotion.key} size={15} />
                        <Text style={[styles.statusMoodText, { color: emotion.color }]}>
                          {emotion.label}
                        </Text>
                      </View>
                    </View>
                    {card.photoUrl ? (
                      <Image
                        accessibilityLabel={`${card.ownerName}的状态照片`}
                        source={{ uri: card.photoUrl }}
                        style={[
                          styles.statusPhotoPair,
                          compact && styles.statusPhotoPairCompact,
                        ]}
                        resizeMode="cover"
                      />
                    ) : null}
                  </View>
                  <Text numberOfLines={compact ? 1 : 2} style={styles.statusNote}>
                    {card.note}
                  </Text>
                </>
              )}
            </Pressable>
          ))}
          {visibleStatusCards.length === 0 ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/emotion/card')}
              style={({ pressed }) => [
                styles.statusEmpty,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons name="cloud-upload-outline" size={21} color={colors.lavenderDark} />
              <View style={styles.statusEmptyCopy}>
                <Text style={styles.statusEmptyTitle}>
                  {statusSyncState === 'loading' ? '正在同步你们的状态' : '还没有共享状态'}
                </Text>
                <Text style={styles.statusEmptyBody}>
                  {statusSyncError ?? '写下一张状态卡片，TA 打开首页就能看到'}
                </Text>
              </View>
            </Pressable>
          ) : null}
        </View>
      </View>

      <View style={styles.section}>
        <SectionTitle title="现在就做" hint="轻轻开始就好" />
        <View style={styles.quickGrid}>
          {quickEntries.map((entry) => (
            <Pressable
              key={entry.title}
              accessibilityRole="button"
              onPress={() => router.push(entry.route)}
              style={({ pressed }) => [
                styles.quickTile,
                compact && styles.quickTileCompact,
                pressed && styles.pressed,
              ]}
            >
              <View style={[styles.quickCornerGlow, { backgroundColor: entry.glow }]} />
              <View style={styles.quickCopy}>
                <Text style={styles.quickTitle}>{entry.title}</Text>
                <Text numberOfLines={1} style={styles.quickSubtitle}>
                  {entry.subtitle}
                </Text>
              </View>
              <View style={styles.quickArtifactWrap}>{entry.renderArtifact()}</View>
            </Pressable>
          ))}
        </View>
      </View>
      <Modal
        visible={selectedStatusCard !== null && !confirmingCancelStatus}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setCancelStatusError(null);
          setSelectedStatusCard(null);
        }}
      >
        <View style={styles.modalBackdrop}>
          <Pressable
            accessibilityLabel="关闭状态卡片背景"
            onPress={() => {
              setCancelStatusError(null);
              setSelectedStatusCard(null);
            }}
            style={StyleSheet.absoluteFill}
          />
          {selectedStatusCard ? (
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
                  onPress={() => {
                    setCancelStatusError(null);
                    setSelectedStatusCard(null);
                  }}
                  style={({ pressed }) => [
                    styles.showcaseDismissIcon,
                    pressed && styles.pressed,
                  ]}
                >
                  <Ionicons name="close" size={18} color={colors.diaryInkSoft} />
                </Pressable>
                {selectedStatusCard.card.hasPhoto ? (
                  selectedStatusCard.card.photoUrl ? (
                    <Image
                      source={{ uri: selectedStatusCard.card.photoUrl }}
                      style={styles.showcasePhoto}
                      resizeMode="cover"
                    />
                  ) : (
                    <SunsetScene tall />
                  )
                ) : (
                  <View
                    style={[
                      styles.showcaseNoPhoto,
                      { backgroundColor: selectedStatusCard.emotion.tint },
                    ]}
                  >
                    <EmotionIcon
                      emotionKey={selectedStatusCard.emotion.key}
                      size={66}
                    />
                    <Text
                      style={[
                        styles.showcaseNoPhotoText,
                        { color: selectedStatusCard.emotion.color },
                      ]}
                    >
                      {selectedStatusCard.emotion.label}
                    </Text>
                  </View>
                )}
                <View style={styles.showcaseCopy}>
                  <View style={styles.showcaseBadges}>
                    <View
                      style={[
                        styles.showcaseEmotionBadge,
                        { backgroundColor: selectedStatusCard.emotion.tint },
                      ]}
                    >
                      <EmotionIcon
                        emotionKey={selectedStatusCard.emotion.key}
                        size={17}
                      />
                      <Text
                        style={[
                          styles.showcaseEmotionText,
                          { color: selectedStatusCard.emotion.color },
                        ]}
                      >
                        {selectedStatusCard.emotion.label}
                      </Text>
                    </View>
                    <Text style={styles.showcaseExpiry}>
                      {selectedStatusCard.card.publishedAt} ·{' '}
                      {selectedStatusCard.card.expiresAt}
                    </Text>
                  </View>
                  <Text style={styles.showcaseNote}>
                    {selectedStatusCard.card.note || '今天的心情，想让你知道。'}
                  </Text>
                  <View style={styles.showcaseSignature}>
                    <UserAvatar
                      avatarKey={selectedStatusCard.card.ownerAvatarKey}
                      avatarUrl={selectedStatusCard.card.ownerAvatarUrl}
                      size={24}
                    />
                    <Text style={styles.showcaseSignatureText}>
                      来自{selectedStatusCard.card.ownerName}
                    </Text>
                  </View>
                </View>
              </View>
              {cancelStatusError ? (
                <Text accessibilityRole="alert" style={styles.showcaseError}>
                  {cancelStatusError}
                </Text>
              ) : null}
              <View style={styles.showcaseActions}>
                {selectedStatusCard.card.ownerId === 'me' ? (
                  <>
                    <Pressable
                      accessibilityLabel="取消状态"
                      accessibilityRole="button"
                      onPress={() => {
                        setCancelStatusError(null);
                        setConfirmingCancelStatus(true);
                      }}
                      style={({ pressed }) => [
                        styles.showcaseActionButton,
                        styles.showcaseCancelButton,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Ionicons
                        name="close-circle-outline"
                        size={18}
                        color={colors.danger}
                      />
                      <Text style={styles.showcaseCancelText}>取消状态</Text>
                    </Pressable>
                    <Pressable
                      accessibilityLabel="更换状态"
                      accessibilityRole="button"
                      onPress={() => {
                        setCancelStatusError(null);
                        setSelectedStatusCard(null);
                        router.push('/emotion/card');
                      }}
                      style={({ pressed }) => [
                        styles.showcaseActionButton,
                        styles.showcaseReplaceButton,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Ionicons
                        name="create-outline"
                        size={18}
                        color={colors.lavenderDark}
                      />
                      <Text style={styles.showcaseReplaceText}>更换状态</Text>
                    </Pressable>
                  </>
                ) : (
                  <Pressable
                    accessibilityLabel="关闭状态卡片"
                    accessibilityRole="button"
                    onPress={() => setSelectedStatusCard(null)}
                    style={({ pressed }) => [
                      styles.showcaseCloseButton,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={styles.showcaseCloseText}>关闭</Text>
                  </Pressable>
                )}
              </View>
            </View>
          ) : null}
        </View>
      </Modal>
      <ConfirmDialog
        visible={confirmingCancelStatus}
        title="确认取消当前状态？"
        body="这只会结束首页的当前状态展示，不会删除共同回忆中的记录。"
        confirmLabel={cancellingStatus ? '正在取消…' : '确认取消'}
        onCancel={() => {
          if (!cancellingStatus) setConfirmingCancelStatus(false);
        }}
        onConfirm={() => {
          if (cancellingStatus) return;
          setCancellingStatus(true);
          setCancelStatusError(null);
          void cancelStatusCard()
            .then(() => {
              setConfirmingCancelStatus(false);
              setSelectedStatusCard(null);
            })
            .catch(() => {
              setConfirmingCancelStatus(false);
              setCancelStatusError('当前状态没有取消成功，请检查网络后重试。');
            })
            .finally(() => setCancellingStatus(false));
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  homeLayout: {
    flex: 1,
    gap: 12,
    paddingBottom: 100,
  },
  homeLayoutCompact: {
    gap: 8,
    paddingBottom: 92,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.x2,
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x3,
  },
  brandMark: {
    width: 44,
    height: 44,
    borderRadius: 15,
    backgroundColor: '#1E1814',
    borderWidth: 1,
    borderColor: 'rgba(233, 185, 127, 0.36)',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    overflow: 'hidden',
    transform: [{ rotate: '-5deg' }],
  },
  brandLogoGlow: {
    position: 'absolute',
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(221, 161, 94, 0.24)',
  },
  brandMiniBlob: {
    position: 'absolute',
    width: 19,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: '#F2EBE1',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  brandMiniBlue: {
    left: 4,
    bottom: 9,
    backgroundColor: '#667D99',
  },
  brandMiniPeach: {
    right: 4,
    bottom: 9,
    backgroundColor: '#CE866A',
  },
  brandMiniEye: {
    width: 2.5,
    height: 2.5,
    borderRadius: 1.5,
    backgroundColor: '#1E1713',
  },
  brandName: {
    color: colors.lavenderDark,
    fontFamily: fonts.display,
    fontSize: 18,
    lineHeight: 21,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  brandLine: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
    lineHeight: 14,
  },
  brandActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  immersiveSlot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    minHeight: 30,
    borderRadius: radius.pill,
    backgroundColor: colors.glassSurface,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassHighlight,
  },
  immersiveSlotText: {
    color: colors.amberBright,
    fontFamily: fonts.body,
    fontSize: 10,
    fontWeight: '600',
  },
  bell: {
    width: 44,
    height: 44,
    borderRadius: 16,
    backgroundColor: colors.glassSurface,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassHighlight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hero: {
    minHeight: 184,
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassHighlight,
    paddingHorizontal: spacing.x5,
    paddingVertical: spacing.x4,
  },
  heroCompact: {
    minHeight: 164,
  },
  heroHalo: {
    position: 'absolute',
    width: 230,
    height: 230,
    borderRadius: 115,
    backgroundColor: 'rgba(221, 161, 94, 0.14)',
    right: -70,
    top: -60,
  },
  heroCopy: {
    width: '72%',
    zIndex: 2,
    gap: spacing.x2,
  },
  heroTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '700',
  },
  heroBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
    marginBottom: spacing.x1,
  },
  heroAction: {
    width: 190,
    maxWidth: '76%',
    alignSelf: 'flex-start',
    marginLeft: -4,
    marginTop: 4,
    transform: [{ translateY: 4 }],
  },
  heroActionCompact: {
    width: 176,
  },
  heroArt: {
    position: 'absolute',
    right: -12,
    bottom: -1,
  },
  statusSection: {
    gap: spacing.x2,
  },
  statusHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: spacing.x2,
  },
  statusTitle: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    fontWeight: '700',
  },
  statusHint: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
  },
  statusRow: {
    flexDirection: 'row',
    gap: spacing.x3,
  },
  statusCard: {
    flex: 1,
    minHeight: 96,
    borderRadius: 20,
    padding: spacing.x2,
    gap: 6,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassHighlight,
  },
  statusCardCompact: {
    minHeight: 84,
  },
  statusCardSingleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.x3,
  },
  statusCardMain: {
    flex: 1,
    gap: 6,
  },
  statusCardPairTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 6,
  },
  statusCardPairLead: {
    flex: 1,
    gap: 5,
  },
  statusEmpty: {
    flex: 1,
    minHeight: 86,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassHighlight,
    backgroundColor: colors.glassSurface,
    paddingHorizontal: spacing.x4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x3,
  },
  statusEmptyCopy: {
    flex: 1,
    gap: 2,
  },
  statusEmptyTitle: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
  },
  statusEmptyBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
    lineHeight: 16,
  },
  statusCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
  },
  statusOwner: {
    flex: 1,
    gap: 1,
  },
  statusPhotoSingle: {
    width: 88,
    height: 88,
    borderRadius: 16,
    backgroundColor: colors.surfaceRaised,
  },
  statusPhotoSingleCompact: {
    width: 76,
    height: 76,
    borderRadius: 14,
  },
  statusPhotoPair: {
    width: 60,
    height: 60,
    borderRadius: 14,
    backgroundColor: colors.surfaceRaised,
  },
  statusPhotoPairCompact: {
    width: 52,
    height: 52,
    borderRadius: 12,
  },
  statusOwnerName: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
  },
  statusExpiry: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 9,
  },
  statusMood: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    backgroundColor: colors.surfaceRaised,
    paddingHorizontal: spacing.x2,
    minHeight: 26,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  statusMoodText: {
    fontFamily: fonts.body,
    fontSize: 10,
    fontWeight: '700',
  },
  statusNote: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 17,
  },
  miniConnection: {
    minHeight: 76,
    borderRadius: radius.large,
    backgroundColor: 'rgba(255,255,255,0.7)',
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.x3,
    gap: spacing.x3,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.peach,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLetter: {
    color: '#704746',
    fontFamily: fonts.display,
    fontSize: 17,
    fontWeight: '700',
  },
  connectionCopy: {
    flex: 1,
    gap: 2,
  },
  connectionTitle: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
  },
  connectionBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
  },
  connectionButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.lavenderPale,
  },
  section: {
    gap: spacing.x2,
  },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: spacing.x2,
  },
  quickTile: {
    width: '48.6%',
    minHeight: 102,
    borderRadius: 20,
    backgroundColor: colors.glassSurface,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassHighlight,
    paddingHorizontal: spacing.x3,
    paddingVertical: spacing.x3,
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  quickTileCompact: {
    minHeight: 86,
    paddingVertical: spacing.x2,
  },
  quickCornerGlow: {
    position: 'absolute',
    right: -20,
    bottom: -20,
    width: 78,
    height: 78,
    borderRadius: 39,
    opacity: 0.72,
  },
  quickCopy: {
    alignItems: 'flex-start',
    gap: 2,
    zIndex: 2,
  },
  quickTitle: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
  },
  quickSubtitle: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 15,
  },
  quickArtifactWrap: {
    position: 'absolute',
    right: 12,
    bottom: 10,
    zIndex: 2,
  },
  note: {
    borderRadius: 24,
    padding: spacing.x4,
    flexDirection: 'row',
    gap: spacing.x3,
    alignItems: 'center',
  },
  noteIcon: {
    width: 42,
    height: 42,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  noteCopy: {
    flex: 1,
    gap: 2,
  },
  noteTitle: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
  },
  noteBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
  },
  pressed: {
    opacity: 0.75,
    transform: [{ scale: 0.985 }],
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(12, 10, 9, 0.72)',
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
  showcasePhoto: {
    width: '100%',
    height: 260,
    borderRadius: 18,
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
  showcaseActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x3,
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
  showcaseError: {
    color: '#FFE0E4',
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  showcaseActionButton: {
    flex: 1,
    height: 48,
    minHeight: 48,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x1,
    paddingHorizontal: spacing.x3,
  },
  showcaseCancelButton: {
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.warmBorder,
  },
  showcaseCancelText: {
    color: colors.danger,
    fontFamily: fonts.body,
    fontSize: 14,
    fontWeight: '700',
  },
  showcaseReplaceButton: {
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.warmBorder,
  },
  showcaseReplaceText: {
    color: colors.amberBright,
    fontFamily: fonts.body,
    fontSize: 14,
    fontWeight: '700',
  },
  showcaseCloseButton: {
    flex: 1,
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
});
