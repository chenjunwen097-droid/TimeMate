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
import { RelationshipOrbs, SunsetScene } from '@/components/Illustrations';
import { UserAvatar } from '@/components/UserAvatar';
import { emotions } from '@/prototype/fixtures';
import { usePrototype } from '@/prototype/PrototypeContext';
import type { StatusCard } from '@/prototype/types';
import { colors, fonts, radius, spacing, typeScale } from '@/theme';

const quickEntries = [
  {
    title: '状态卡片',
    subtitle: '共享状态',
    icon: 'albums-outline' as const,
    tint: '#FFE4DA',
    route: '/emotion/card' as const,
  },
  {
    title: '情感胶囊',
    subtitle: '快速发送',
    icon: 'sparkles-outline' as const,
    tint: '#E6E4FF',
    route: '/emotion/capsule' as const,
  },
  {
    title: '日记',
    subtitle: '记录今日',
    icon: 'book-outline' as const,
    tint: '#DFF1E9',
    route: '/emotion/diary' as const,
  },
  {
    title: '关系沙盘',
    subtitle: '探索内心',
    icon: 'leaf-outline' as const,
    tint: '#EEEAFF',
    route: '/relationship/sandbox' as const,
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
    emotion: (typeof emotions)[number];
  } | null>(null);
  const [confirmingCancelStatus, setConfirmingCancelStatus] = useState(false);
  const [cancellingStatus, setCancellingStatus] = useState(false);
  const [cancelStatusError, setCancelStatusError] = useState<string | null>(null);
  const myEmotion = currentStatusCard
    ? emotions.find((emotion) => emotion.key === currentStatusCard.emotion) ?? emotions[0]
    : null;
  const partnerEmotion = partnerStatusCard
    ? emotions.find((emotion) => emotion.key === partnerStatusCard.emotion) ?? emotions[0]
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
          <LinearGradient
            accessibilityLabel="TimeMate 品牌图标"
            colors={['#8796F2', '#686FD4']}
            style={styles.brandMark}
          >
            <Ionicons name="heart" size={30} color={colors.white} />
            <Ionicons name="heart" size={22} color="#E95668" style={styles.brandHeart} />
            <View style={[styles.brandDot, styles.brandDotOne]} />
            <View style={[styles.brandDot, styles.brandDotTwo]} />
            <View style={[styles.brandDot, styles.brandDotThree]} />
          </LinearGradient>
          <View>
            <Text style={styles.brandName}>TimeMate</Text>
            <Text style={styles.brandLine}>在意彼此，也照顾自己</Text>
          </View>
        </View>
        <View style={styles.brandActions}>
          <Pressable
            accessibilityLabel="打开麦麦聊天"
            onPress={() => router.push('/mamai')}
            style={styles.bell}
          >
            <Ionicons name="chatbubble-ellipses-outline" size={21} color={colors.ink} />
          </Pressable>
        </View>
      </View>

      <View style={[styles.hero, compact && styles.heroCompact]}>
        <LinearGradient
          colors={['rgba(255,255,255,0.86)', 'rgba(235,234,255,0.9)']}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.heroHalo} />
        <View style={styles.heroCopy}>
          <Text style={styles.heroTitle}>今天过得怎么样？</Text>
          <Text numberOfLines={2} style={styles.heroBody}>
            选一张照片和心情，分享你此刻的状态。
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
                      <UserAvatar avatarKey={card.ownerAvatarKey} size={30} />
                      <View style={styles.statusOwner}>
                        <Text style={styles.statusOwnerName}>{card.ownerName}</Text>
                        <Text style={styles.statusExpiry}>{card.expiresAt}</Text>
                      </View>
                    </View>
                    <View style={styles.statusMood}>
                      <Ionicons
                        name={emotion.icon as keyof typeof Ionicons.glyphMap}
                        size={14}
                        color={emotion.color}
                      />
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
                        <UserAvatar avatarKey={card.ownerAvatarKey} size={26} />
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
                        <Ionicons
                          name={emotion.icon as keyof typeof Ionicons.glyphMap}
                          size={13}
                          color={emotion.color}
                        />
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
                  {statusSyncError ?? '写下一张状态卡片，TA 打开首页就能看到。'}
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
              <View style={[styles.quickIcon, compact && styles.quickIconCompact, { backgroundColor: entry.tint }]}>
                <Ionicons name={entry.icon} size={compact ? 20 : 22} color={colors.lavenderDark} />
              </View>
              <View style={styles.quickCopy}>
                <Text style={styles.quickTitle}>{entry.title}</Text>
                <Text style={styles.quickSubtitle}>{entry.subtitle}</Text>
              </View>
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
                  <Ionicons name="close" size={18} color={colors.inkSoft} />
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
                    <Ionicons
                      name={
                        selectedStatusCard.emotion
                          .icon as keyof typeof Ionicons.glyphMap
                      }
                      size={52}
                      color={selectedStatusCard.emotion.color}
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
                      <Ionicons
                        name={
                          selectedStatusCard.emotion
                            .icon as keyof typeof Ionicons.glyphMap
                        }
                        size={15}
                        color={selectedStatusCard.emotion.color}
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
    height: 40,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    transform: [{ rotate: '-5deg' }],
  },
  brandHeart: {
    position: 'absolute',
  },
  brandDot: {
    position: 'absolute',
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#F0C64C',
  },
  brandDotOne: {
    top: 1,
    right: 2,
  },
  brandDotTwo: {
    top: 10,
    left: 1,
    width: 3,
    height: 3,
  },
  brandDotThree: {
    right: 4,
    bottom: 4,
    width: 3,
    height: 3,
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
    gap: 6,
  },
  bell: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.66)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hero: {
    minHeight: 184,
    borderRadius: 32,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.92)',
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
    backgroundColor: 'rgba(195,204,255,0.35)',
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
    borderColor: 'rgba(255,255,255,0.75)',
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
    borderColor: 'rgba(255,255,255,0.75)',
    backgroundColor: 'rgba(255,255,255,0.56)',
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
    backgroundColor: 'rgba(255,255,255,0.45)',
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
    backgroundColor: 'rgba(255,255,255,0.45)',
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
    backgroundColor: 'rgba(255,255,255,0.65)',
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
    gap: spacing.x2,
  },
  quickTile: {
    width: '48%',
    minHeight: 90,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.62)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.82)',
    padding: spacing.x2,
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.x2,
  },
  quickTileCompact: {
    minHeight: 78,
  },
  quickIcon: {
    width: 38,
    height: 38,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickIconCompact: {
    width: 34,
    height: 34,
    borderRadius: 12,
  },
  quickCopy: {
    alignItems: 'center',
    gap: 3,
  },
  quickTitle: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '700',
    textAlign: 'center',
  },
  quickSubtitle: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
    lineHeight: 14,
    textAlign: 'center',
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
    backgroundColor: 'rgba(26, 22, 46, 0.56)',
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
    borderRadius: 30,
    backgroundColor: '#FFFDFB',
    padding: spacing.x4,
    gap: spacing.x4,
    shadowColor: '#251F47',
    shadowOpacity: 0.24,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 16 },
    elevation: 9,
  },
  showcaseTape: {
    position: 'absolute',
    width: 74,
    height: 24,
    backgroundColor: 'rgba(255,238,195,0.85)',
    top: -10,
    alignSelf: 'center',
    transform: [{ rotate: '4deg' }],
    zIndex: 2,
  },
  showcasePhoto: {
    width: '100%',
    height: 260,
    borderRadius: 24,
  },
  showcaseNoPhoto: {
    height: 240,
    borderRadius: 24,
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
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
  },
  showcaseNote: {
    color: colors.ink,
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
    color: colors.inkSoft,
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
    backgroundColor: 'rgba(255,255,255,0.88)',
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
    backgroundColor: 'rgba(255,255,255,0.92)',
  },
  showcaseCancelText: {
    color: colors.danger,
    fontFamily: fonts.body,
    fontSize: 14,
    fontWeight: '700',
  },
  showcaseReplaceButton: {
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderWidth: 1,
    borderColor: 'rgba(85, 91, 190, 0.16)',
  },
  showcaseReplaceText: {
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 14,
    fontWeight: '700',
  },
  showcaseCloseButton: {
    flex: 1,
    height: 48,
    minHeight: 48,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.9)',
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
