import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { type Href, router } from 'expo-router';
import { useState } from 'react';
import {
  Image,
  type ImageSourcePropType,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';

import {
  ConfirmDialog,
  PrimaryButton,
  Screen,
  SectionTitle,
} from '@/components/AppChrome';
import { EmotionIcon } from '@/components/EmotionIcon';
import { AdaptiveStatusPhoto } from '@/components/AdaptiveStatusPhoto';
import { SunsetScene } from '@/components/Illustrations';
import { SoftRadialGlow } from '@/components/LivingAmberGlow';
import { GlassCard } from '@/components/ui/GlassCard';
import { MaMaiAvatar, UserAvatar } from '@/components/UserAvatar';
import { TimeMateBrandMark } from '@/components/TimeMateBrandMark';
import { useDoll } from '@/doll/DollProvider';
import { resolveEmotion } from '@/prototype/fixtures';
import type { Emotion, StatusCard } from '@/prototype/types';
import { usePrototype } from '@/prototype/PrototypeContext';
import { colors, fonts, radius, spacing, typeScale } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';

const HERO_SCENE_DARK = require('../../../assets/home/hero-scene-dark.png');
const HERO_SCENE_LIGHT = require('../../../assets/home/hero-scene-light.png');
const ARTIFACT_DOLL_BEAR_LAMP = require('../../../assets/home/artifact-doll-bear-lamp.webp');
const ARTIFACT_DOLL_BEAR_LAMP_DARK = require('../../../assets/home/artifact-doll-bear-lamp-dark.png');
const ARTIFACT_CAPSULE_3D = require('../../../assets/home/artifact-capsule-3d.webp');
const ARTIFACT_CAPSULE_DARK = require('../../../assets/home/artifact-capsule-dark.png');
const ARTIFACT_DIARY_3D = require('../../../assets/home/artifact-diary-3d.webp');
const ARTIFACT_DIARY_DARK = require('../../../assets/home/artifact-diary-dark.png');
const ARTIFACT_ROOM_LAMP_3D = require('../../../assets/home/artifact-room-lamp-3d.webp');
const ARTIFACT_ROOM_LAMP_DARK = require('../../../assets/home/artifact-room-lamp-dark.png');

const quickEntries: readonly {
  title: string;
  badge?: string;
  route: Href;
  artifactLight: ImageSourcePropType;
  artifactDark: ImageSourcePropType;
}[] = [
  {
    title: '玩偶灯语',
    badge: '联动',
    route: '/doll/light' as Href,
    artifactLight: ARTIFACT_DOLL_BEAR_LAMP,
    artifactDark: ARTIFACT_DOLL_BEAR_LAMP_DARK,
  },
  {
    title: '情感胶囊',
    badge: '联动',
    route: '/emotion/capsule',
    artifactLight: ARTIFACT_CAPSULE_3D,
    artifactDark: ARTIFACT_CAPSULE_DARK,
  },
  {
    title: '私密日记',
    route: '/emotion/diary',
    artifactLight: ARTIFACT_DIARY_3D,
    artifactDark: ARTIFACT_DIARY_DARK,
  },
  {
    title: '沉浸房间',
    route: '/room',
    artifactLight: ARTIFACT_ROOM_LAMP_3D,
    artifactDark: ARTIFACT_ROOM_LAMP_DARK,
  },
];

export default function HomeScreen() {
  const { isDark, colors: themeColors } = useTheme();
  const { partnerMeta } = useDoll();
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
      silkBackdrop
      style={[styles.homeLayout, compact && styles.homeLayoutCompact]}
    >
      <View style={styles.brandRow}>
        <View style={styles.brand}>
          <TimeMateBrandMark size={44} />
          <View>
            <Text style={[styles.brandName, { color: themeColors.ink }]}>
              TimeMate
            </Text>
            <Text style={[styles.brandLine, { color: themeColors.inkSoft }]}>
              在意彼此，也照顾自己
            </Text>
          </View>
        </View>
        <View style={styles.brandActions}>
          <Pressable
            accessibilityLabel="打开玩偶灯语"
            accessibilityRole="button"
            onPress={() => router.push('/doll/light' as Href)}
            style={({ pressed }) => [
              styles.dollOnlinePill,
              {
                backgroundColor: isDark
                  ? 'rgba(51, 38, 30, 0.72)'
                  : 'rgba(255, 250, 243, 0.80)',
                borderColor: isDark
                  ? 'rgba(245, 200, 130, 0.28)'
                  : 'rgba(237, 224, 206, 0.90)',
              },
              pressed && styles.pressed,
            ]}
          >
            <View style={styles.dollLedWrap}>
              <SoftRadialGlow
                size={20}
                color="rgba(255, 208, 120, 0.78)"
                midColor="rgba(231, 174, 100, 0.30)"
                minOpacity={0.65}
                maxOpacity={1}
                durationMs={2400}
              />
              <View
                style={[
                  styles.dollLedDot,
                  { backgroundColor: partnerMeta.ledColor },
                  Platform.OS === 'web'
                    ? ({
                        boxShadow: '0 0 10px 3px rgba(246, 198, 108, 0.78)',
                      } as unknown as ViewStyle)
                    : undefined,
                ]}
              />
            </View>
            <Text
              numberOfLines={1}
              style={[
                styles.dollOnlineText,
                { color: isDark ? '#F3CC8E' : '#5E4B3A' },
              ]}
            >
              {partnerMeta.shortLabel}
            </Text>
          </Pressable>
          <Pressable
            accessibilityLabel="打开麦麦聊天"
            onPress={() => router.push('/mamai')}
            style={({ pressed }) => [
              styles.bell,
              isDark
                ? [
                    {
                      backgroundColor: 'rgba(44, 32, 23, 0.84)',
                      borderWidth: Platform.OS === 'web' ? 0 : 1,
                      borderColor: 'rgba(255, 224, 160, 0.68)',
                    },
                    Platform.OS === 'web'
                      ? ({
                          boxShadow:
                            '0 0 18px rgba(245, 178, 78, 0.30), 0 0 6px rgba(255, 206, 122, 0.22), 0 4px 12px rgba(0, 0, 0, 0.36)',
                        } as unknown as ViewStyle)
                      : styles.bellDarkNativeShadow,
                  ]
                : {
                    backgroundColor: '#FFFDF9',
                    borderWidth: 1,
                    borderColor: themeColors.glassHighlight,
                    shadowColor: '#8B653B',
                    shadowOpacity: 0.12,
                    shadowRadius: 8,
                    shadowOffset: { width: 0, height: 3 },
                    elevation: 3,
                  },
              pressed && styles.pressed,
            ]}
          >
            <MaMaiAvatar size={32} frameless />
            {isDark && Platform.OS === 'web' ? (
              <View
                pointerEvents="none"
                style={[
                  StyleSheet.absoluteFill,
                  {
                    borderRadius: 14,
                    padding: 1,
                    backgroundImage:
                      'linear-gradient(135deg, rgba(255, 224, 160, 0.88) 0%, rgba(235, 178, 104, 0.24) 40%, rgba(255, 206, 122, 0.72) 100%)',
                    WebkitMask:
                      'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
                    WebkitMaskComposite: 'xor',
                    maskComposite: 'exclude',
                  } as unknown as ViewStyle,
                ]}
              />
            ) : null}
          </Pressable>
        </View>
      </View>

      <View style={styles.heroWrap}>
        {Platform.OS === 'web' ? (
          <View
            pointerEvents="none"
            style={[
              styles.heroExternalHaloWeb,
              {
                backgroundImage: isDark
                  ? 'radial-gradient(ellipse 68% 64% at 72% 58%, rgba(255, 190, 92, 0.36) 0%, rgba(231, 164, 68, 0.14) 48%, transparent 78%)'
                  : 'radial-gradient(ellipse 68% 64% at 72% 58%, rgba(250, 204, 134, 0.42) 0%, rgba(245, 214, 168, 0.16) 48%, transparent 78%)',
                filter: 'blur(18px)',
              } as unknown as ViewStyle,
            ]}
          />
        ) : (
          <SoftRadialGlow
            size={260}
            color={isDark ? 'rgba(255, 190, 92, 0.36)' : 'rgba(250, 204, 134, 0.42)'}
            midColor={isDark ? 'rgba(231, 164, 68, 0.14)' : 'rgba(245, 214, 168, 0.16)'}
            minOpacity={0.68}
            maxOpacity={0.96}
            durationMs={4400}
            style={styles.heroExternalHaloNative}
          />
        )}
        <GlassCard
          variant="primary"
          style={[styles.hero, compact && styles.heroCompact]}
        >
          <SoftRadialGlow
            size={210}
            color={isDark ? 'rgba(245, 192, 114, 0.42)' : 'rgba(245, 204, 139, 0.50)'}
            midColor={isDark ? 'rgba(217, 148, 76, 0.16)' : 'rgba(233, 184, 117, 0.18)'}
            minOpacity={0.68}
            maxOpacity={1}
            durationMs={4200}
            style={styles.heroHalo}
          />
          <View style={styles.heroCopy}>
            <Text style={[styles.heroTitle, { color: themeColors.ink }]}>
              今天过得怎么样？
            </Text>
            <Text numberOfLines={2} style={[styles.heroBody, { color: themeColors.inkSoft }]}>
              选一张照片和心情，分享你此刻的状态
            </Text>
            <View style={[styles.heroAction, compact && styles.heroActionCompact]}>
              <PrimaryButton
                compact
                icon="create-outline"
                label="写下此刻心情"
                trailingIcon="chevron-forward"
                onPress={() => router.push('/emotion/card')}
              />
            </View>
          </View>
          <View style={styles.heroArt}>
            <Image
              accessibilityLabel="TimeMate 双玩偶与金色爱心"
              source={isDark ? HERO_SCENE_DARK : HERO_SCENE_LIGHT}
              style={[styles.heroDollsImage, compact && styles.heroDollsImageCompact]}
              resizeMode="contain"
            />
          </View>
        </GlassCard>
      </View>

      <View style={styles.statusSection}>
        <SectionTitle title="你们的状态" hint="双方可见 · 48 小时后下线 >" />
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
              style={({ pressed }) => [styles.statusCardPressable, pressed && styles.pressed]}
            >
              <GlassCard
                variant="secondary"
                innerOverlay={
                  <>
                    <LinearGradient
                      pointerEvents="none"
                      colors={
                        isDark
                          ? ['rgba(231, 174, 100, 0.14)', 'rgba(231, 174, 100, 0.02)', 'rgba(245, 195, 118, 0.12)']
                          : ['rgba(255, 255, 255, 0.42)', 'rgba(252, 228, 220, 0.22)', 'rgba(250, 212, 204, 0.34)']
                      }
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={StyleSheet.absoluteFill}
                    />
                    {Platform.OS === 'web' ? (
                      <View
                        pointerEvents="none"
                        style={[
                          StyleSheet.absoluteFill,
                          {
                            backgroundImage: isDark
                              ? 'radial-gradient(150px 85px at 14% 108%, rgba(245, 184, 88, 0.18) 0%, rgba(231, 164, 68, 0.06) 52%, transparent 100%)'
                              : 'radial-gradient(150px 85px at 14% 108%, rgba(255, 245, 234, 0.62) 0%, rgba(250, 214, 206, 0.18) 55%, transparent 100%)',
                          } as unknown as ViewStyle,
                        ]}
                      />
                    ) : (
                      <SoftRadialGlow
                        size={140}
                        color={isDark ? 'rgba(245, 184, 88, 0.18)' : 'rgba(255, 245, 234, 0.55)'}
                        midColor={isDark ? 'rgba(231, 164, 68, 0.06)' : 'rgba(250, 214, 206, 0.18)'}
                        minOpacity={0.7}
                        maxOpacity={0.9}
                        durationMs={5200}
                        style={styles.statusLowerLeftGlowNative}
                      />
                    )}
                  </>
                }
                style={[styles.statusCard, compact && styles.statusCardCompact]}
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
                        <Text style={[styles.statusOwnerName, { color: themeColors.ink }]}>
                          {card.ownerName}
                        </Text>
                        <Text style={[styles.statusExpiry, { color: themeColors.inkSoft }]}>
                          {card.expiresAt}
                        </Text>
                      </View>
                    </View>
                    <View
                      style={[
                        styles.statusMood,
                        { backgroundColor: themeColors.surfaceRaised },
                      ]}
                    >
                      <EmotionIcon emotionKey={emotion.key} size={16} />
                      <Text style={[styles.statusMoodText, { color: emotion.color }]}>
                        {emotion.label}
                      </Text>
                    </View>
                    <Text
                      numberOfLines={compact ? 1 : 2}
                      style={[styles.statusNote, { color: themeColors.ink }]}
                    >
                      {card.note}
                    </Text>
                  </View>
                  <View style={styles.statusHeartWrap} pointerEvents="none">
                    <Ionicons
                      name="heart-outline"
                      size={22}
                      color={isDark ? '#E4AD67' : '#DFAA65'}
                      style={styles.statusHeartIcon}
                    />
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
                          <Text
                            numberOfLines={1}
                            style={[styles.statusOwnerName, { color: themeColors.ink }]}
                          >
                            {card.ownerName}
                          </Text>
                          <Text
                            numberOfLines={1}
                            style={[styles.statusExpiry, { color: themeColors.inkSoft }]}
                          >
                            {card.expiresAt}
                          </Text>
                        </View>
                      </View>
                      <View
                        style={[
                          styles.statusMood,
                          { backgroundColor: themeColors.surfaceRaised },
                        ]}
                      >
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
                  <Text
                    numberOfLines={compact ? 1 : 2}
                    style={[styles.statusNote, { color: themeColors.ink }]}
                  >
                    {card.note}
                  </Text>
                </>
              )}
              </GlassCard>
            </Pressable>
          ))}
          {visibleStatusCards.length === 0 ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/emotion/card')}
              style={({ pressed }) => [styles.statusCardPressable, pressed && styles.pressed]}
            >
              <GlassCard
                variant="secondary"
                innerOverlay={
                  <>
                    <LinearGradient
                      pointerEvents="none"
                      colors={
                        isDark
                          ? ['rgba(231, 174, 100, 0.14)', 'rgba(231, 174, 100, 0.02)', 'rgba(245, 195, 118, 0.12)']
                          : ['rgba(255, 255, 255, 0.42)', 'rgba(252, 228, 220, 0.22)', 'rgba(250, 212, 204, 0.34)']
                      }
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={StyleSheet.absoluteFill}
                    />
                    {Platform.OS === 'web' ? (
                      <View
                        pointerEvents="none"
                        style={[
                          StyleSheet.absoluteFill,
                          {
                            backgroundImage: isDark
                              ? 'radial-gradient(150px 85px at 14% 108%, rgba(245, 184, 88, 0.18) 0%, rgba(231, 164, 68, 0.06) 52%, transparent 100%)'
                              : 'radial-gradient(150px 85px at 14% 108%, rgba(255, 245, 234, 0.62) 0%, rgba(250, 214, 206, 0.18) 55%, transparent 100%)',
                          } as unknown as ViewStyle,
                        ]}
                      />
                    ) : (
                      <SoftRadialGlow
                        size={140}
                        color={isDark ? 'rgba(245, 184, 88, 0.18)' : 'rgba(255, 245, 234, 0.55)'}
                        midColor={isDark ? 'rgba(231, 164, 68, 0.06)' : 'rgba(250, 214, 206, 0.18)'}
                        minOpacity={0.7}
                        maxOpacity={0.9}
                        durationMs={5200}
                        style={styles.statusLowerLeftGlowNative}
                      />
                    )}
                  </>
                }
                style={styles.statusEmpty}
              >
                <Ionicons
                  name="cloud-upload-outline"
                  size={21}
                  color={themeColors.amberAccentText}
                />
                <View style={styles.statusEmptyCopy}>
                  <Text style={[styles.statusEmptyTitle, { color: themeColors.ink }]}>
                    {statusSyncState === 'loading' ? '正在同步你们的状态' : '还没有共享状态'}
                  </Text>
                  <Text style={[styles.statusEmptyBody, { color: themeColors.inkSoft }]}>
                    {statusSyncError ?? '写下一张状态卡片，TA 打开首页就能看到'}
                  </Text>
                </View>
              </GlassCard>
            </Pressable>
          ) : null}
        </View>
      </View>

      <View style={styles.section}>
        <SectionTitle title="现在就做" hint="轻轻开始就好 ♡" />
        <View style={styles.quickGrid}>
          {quickEntries.map((entry, idx) => (
            <Pressable
              key={entry.title}
              accessibilityRole="button"
              onPress={() => router.push(entry.route)}
              style={({ pressed }) => [styles.quickTilePressable, pressed && styles.pressed]}
            >
              <GlassCard
                variant="tile"
                innerOverlay={
                  !isDark ? (
                    <View
                      pointerEvents="none"
                      style={[
                        styles.quickSilkArc,
                        idx % 2 === 1 && styles.quickSilkArcAlt,
                        idx >= 2 && styles.quickSilkArcBottom,
                      ]}
                    >
                      <LinearGradient
                        colors={
                          idx % 2 === 0
                            ? ['rgba(255, 245, 240, 0.58)', 'rgba(248, 212, 202, 0.32)']
                            : ['rgba(255, 248, 242, 0.56)', 'rgba(244, 212, 186, 0.30)']
                        }
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={StyleSheet.absoluteFill}
                      />
                    </View>
                  ) : null
                }
                style={[styles.quickTile, compact && styles.quickTileCompact]}
              >
                {isDark ? (
                  <SoftRadialGlow
                    size={112}
                    color="rgba(255, 192, 92, 0.38)"
                    midColor="rgba(231, 162, 68, 0.14)"
                    minOpacity={0.55}
                    maxOpacity={0.85}
                    durationMs={4000}
                    style={[
                      styles.quickCornerGlow,
                      Platform.OS === 'web'
                        ? ({ mixBlendMode: 'screen' } as unknown as ViewStyle)
                        : undefined,
                    ]}
                  />
                ) : entry.badge ? (
                  <SoftRadialGlow
                    size={104}
                    color="rgba(245, 204, 139, 0.28)"
                    midColor="rgba(233, 184, 117, 0.10)"
                    minOpacity={0.38}
                    maxOpacity={0.68}
                    durationMs={4000}
                    style={styles.quickCornerGlow}
                  />
                ) : null}
                <View style={styles.quickCopy}>
                  <View style={styles.quickTitleRow}>
                    <Text style={[styles.quickTitle, { color: themeColors.ink }]}>
                      {entry.title}
                    </Text>
                    {entry.badge ? (
                      <View
                        style={[
                          styles.linkBadge,
                          {
                            backgroundColor: themeColors.amberSoft,
                            borderColor: 'rgba(231, 174, 100, 0.36)',
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.linkBadgeText,
                            { color: themeColors.amberAccentText },
                          ]}
                        >
                          {entry.badge}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </View>
                <View
                  style={[
                    styles.quickChevron,
                    {
                      backgroundColor: isDark
                        ? 'rgba(255, 246, 232, 0.06)'
                        : 'rgba(255, 255, 255, 0.56)',
                      borderColor: isDark
                        ? 'rgba(255, 246, 232, 0.20)'
                        : 'rgba(196, 152, 102, 0.32)',
                    },
                  ]}
                >
                  <Ionicons name="chevron-forward" size={12} color={themeColors.inkSoft} />
                </View>
                <View style={styles.quickArtifactWrap}>
                  <Image
                    source={isDark ? entry.artifactDark : entry.artifactLight}
                    style={[
                      styles.quickArtifactImage,
                      compact && styles.quickArtifactImageCompact,
                    ]}
                    resizeMode="contain"
                  />
                </View>
              </GlassCard>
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
                    <AdaptiveStatusPhoto
                      accessibilityLabel="状态卡片大图"
                      uri={selectedStatusCard.card.photoUrl}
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
    justifyContent: 'space-between',
    gap: 14,
    paddingBottom: 112,
  },
  homeLayoutCompact: {
    gap: 8,
    paddingBottom: 96,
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
  dollOnlinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    minHeight: 32,
    maxWidth: 134,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  dollLedWrap: {
    width: 12,
    height: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dollLedDot: {
    position: 'absolute',
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  dollOnlineText: {
    fontFamily: fonts.body,
    fontSize: 10,
    fontWeight: '600',
  },
  bell: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellDarkNativeShadow: {
    shadowColor: '#F2AE4E',
    shadowOpacity: 0.28,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
    elevation: 5,
  },
  heroWrap: {
    position: 'relative',
    overflow: 'visible',
  },
  heroExternalHaloWeb: {
    position: 'absolute',
    top: -22,
    right: -22,
    bottom: -22,
    left: -18,
    borderRadius: 44,
  },
  heroExternalHaloNative: {
    position: 'absolute',
    right: -36,
    bottom: -32,
  },
  hero: {
    minHeight: 184,
    paddingHorizontal: spacing.x5,
    paddingVertical: spacing.x4,
  },
  heroCompact: {
    minHeight: 164,
  },
  heroHalo: {
    position: 'absolute',
    right: -12,
    top: -14,
  },
  heroCopy: {
    width: '75%',
    zIndex: 3,
    gap: spacing.x2,
  },
  heroTitle: {
    fontFamily: fonts.display,
    fontSize: 23,
    lineHeight: 31,
    fontWeight: '700',
  },
  heroBody: {
    fontFamily: fonts.body,
    fontSize: 11.5,
    lineHeight: 17,
    marginBottom: spacing.x1,
  },
  heroAction: {
    width: 146,
    maxWidth: '90%',
    alignSelf: 'flex-start',
    marginTop: 14,
    marginLeft: 2,
  },
  heroActionCompact: {
    width: 138,
    marginTop: 10,
  },
  heroArt: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    zIndex: 1,
  },
  heroDollsImage: {
    width: 166,
    height: 132,
  },
  heroDollsImageCompact: {
    width: 148,
    height: 118,
  },
  statusSection: {
    marginTop: 4,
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
  statusCardPressable: {
    flex: 1,
  },
  statusLowerLeftGlowNative: {
    position: 'absolute',
    left: -50,
    bottom: -60,
  },
  statusCard: {
    minHeight: 96,
    padding: spacing.x2,
    gap: 6,
  },
  statusCardCompact: {
    minHeight: 84,
  },
  statusCardSingleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
  },
  statusCardMain: {
    flex: 1,
    gap: 6,
  },
  statusHeartWrap: {
    width: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusHeartIcon: {
    transform: [{ rotate: '-10deg' }],
    opacity: 0.9,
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
    minHeight: 86,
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
    width: 90,
    height: 90,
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
  quickTilePressable: {
    width: '48.6%',
  },
  quickTile: {
    width: '100%',
    minHeight: 104,
    paddingHorizontal: spacing.x3,
    paddingVertical: spacing.x3,
    justifyContent: 'space-between',
  },
  quickTileCompact: {
    minHeight: 88,
    paddingVertical: spacing.x2,
  },
  quickCornerGlow: {
    position: 'absolute',
    right: -20,
    bottom: -20,
  },
  quickSilkArc: {
    position: 'absolute',
    right: -22,
    bottom: -24,
    width: 124,
    height: 84,
    borderTopLeftRadius: 78,
    borderTopWidth: 1.5,
    borderLeftWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.72)',
    overflow: 'hidden',
    opacity: 0.85,
  },
  quickSilkArcAlt: {
    right: -28,
    bottom: -18,
    width: 132,
    height: 76,
    borderTopLeftRadius: 92,
  },
  quickSilkArcBottom: {
    right: -16,
    bottom: -26,
    width: 112,
    height: 86,
    borderTopLeftRadius: 68,
  },
  quickCopy: {
    alignItems: 'flex-start',
    gap: 3,
    zIndex: 2,
  },
  quickTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  quickTitle: {
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
  },
  linkBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
    borderWidth: 0.75,
  },
  linkBadgeText: {
    fontFamily: fonts.body,
    fontSize: 8,
    fontWeight: '700',
  },
  quickChevron: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  quickArtifactWrap: {
    position: 'absolute',
    right: 6,
    bottom: 4,
    zIndex: 2,
  },
  quickArtifactImage: {
    width: 68,
    height: 68,
  },
  quickArtifactImageCompact: {
    width: 56,
    height: 56,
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
