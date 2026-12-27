import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Image,
  type ImageSourcePropType,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';

import { useFocusEffect, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { PearlReflections } from '../../src/components/PearlReflections';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronRight, CircleX, Heart, PenLine, X } from 'lucide-react-native';
import {
  DangerButton,
  DollGlowDot,
  GlassSurface,
  IconButton,
  PrimaryButton,
  Screen,
  SecondaryButton,
} from '../../src/components';
import { AdaptiveStatusPhoto } from '../../src/components/AdaptiveStatusPhoto';
import {
  StatusCardAuthorAvatar,
  StatusCardEmotionIcon,
} from '../../src/components/StatusCardVisuals';
import { AppIcon } from '../../src/components/AppIcon';
import type { StatusCardDto } from '../../src/contracts/api';
import {
  useAuth,
  useCapsules,
  useCouple,
  useDevice,
  useDoll,
  useGuardReview,
  usePartnerChat,
  useStatusCards,
} from '../../src/providers';
import { selectHomeNotice } from '../../src/state/homeNotice';
import {
  EMOTION_LABELS,
  EMOTION_TINTS,
  HOME_STATUS_CARD_HEIGHT,
  HOME_STATUS_PAIR_PHOTO_SIZE,
  HOME_STATUS_SINGLE_PHOTO_SIZE,
  getHomeStatusLayout,
  getRemainingHoursLabel,
  isStatusCardActive,
} from '../../src/state/statusCard';
import { DOLL_LIGHT_META, resolvePartnerLamp } from '../../src/state/dollLight';
import { useThemeMode, useThemeTokens, type ThemeMode } from '../../src/theme';
import { PEARL_GLOW_TOKENS } from '../../src/theme/tokens';
import { pearl as detailTheme } from '../../src/theme/pearl';
import { useTabBarLayout } from '../../src/components/useTabBarLayout';
import {
  HOME_ARTIFACT,
  computeArtifactBreathRatio,
  getHomeArtifactVisual,
  getHomeLampBadge,
  getHomeMood,
  getPearlHomeLayout,
} from '../../src/theme/homeArtifact';

const AMBIENT_GLOW = require('../../assets/home/amber-glow-soft.png');
const MAMAI_AVATAR = require('../../assets/images/mamai-avatar.png');
const HERO_DARK = require('../../assets/home/hero-scene-dark.png');
const HERO_LIGHT = require('../../assets/home/hero-scene-light.png');
const ARTIFACT_DOLL_DARK = require('../../assets/home/artifact-doll-dark.png');
const ARTIFACT_DOLL_LIGHT = require('../../assets/home/artifact-doll-light.png');
const ARTIFACT_CAPSULE_DARK = require('../../assets/home/artifact-capsule-dark.png');
const ARTIFACT_CAPSULE_LIGHT = require('../../assets/home/artifact-capsule-light.png');

/** 浅色保持局部心灯和接触阴影静止，深色沿用错峰呼吸光晕。 */
function QuickArtifact({
  source,
  mode,
  glowColor,
  delayMs,
  size = HOME_ARTIFACT.iconSize,
}: {
  source: ImageSourcePropType;
  mode: ThemeMode;
  glowColor: string;
  delayMs: number;
  size?: number;
}) {
  const visual = getHomeArtifactVisual(mode);
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (mode === 'light') {
      progress.setValue(0.8);
      return;
    }
    let cancelled = false;
    let animation: Animated.CompositeAnimation | null = null;
    const halfPeriod = HOME_ARTIFACT.breathPeriodMs / 2;
    const step = (toValue: number) =>
      Animated.timing(progress, {
        toValue,
        duration: halfPeriod,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
      });
    const startLoop = () => {
      if (cancelled) return;
      animation = Animated.sequence([
        Animated.delay(delayMs),
        Animated.loop(Animated.sequence([step(1), step(0)])),
      ]);
      animation.start();
    };
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (cancelled) return;
        if (reduced) {
          progress.setValue(0.65);
          return;
        }
        startLoop();
      })
      .catch(startLoop);
    return () => {
      cancelled = true;
      animation?.stop();
    };
  }, [delayMs, mode, progress]);

  const haloOpacity = progress.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0, 0.5, 1].map(
      (p) => visual.haloPeakOpacity * computeArtifactBreathRatio(p),
    ),
  });
  const haloScale = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0.94, 1.06],
  });

  return (
    <View style={styles.artifactWrap}>
      <Animated.Image
        source={AMBIENT_GLOW}
        tintColor={glowColor}
        style={[
          styles.artifactHalo,
          {
            width: visual.haloSize,
            height: visual.haloSize,
            opacity: haloOpacity,
            transform: [{ scale: haloScale }],
          },
        ]}
        resizeMode="contain"
        pointerEvents="none"
      />
      {mode === 'light' && (
        <Image
          source={AMBIENT_GLOW}
          tintColor="#B1632A"
          style={[styles.artifactShadow, { bottom: size === HOME_ARTIFACT.lightBearIconSize ? 2 : -2 }]}
          resizeMode="stretch"
          accessible={false}
        />
      )}
      <Image
        source={source}
        style={[
          { width: size, height: size },
          mode === 'light' && (source === ARTIFACT_CAPSULE_LIGHT ? detailTheme.capsuleArt : styles.pearlArtifact),
        ]}
        resizeMode="contain"
        accessible={false}
      />
    </View>
  );
}

function PillConvexGlass({ mode }: { mode: ThemeMode }) {
  return (
    <>
      <LinearGradient
        testID="doll-pill-convex-highlight"
        colors={
          mode === 'dark'
            ? ['rgba(255, 240, 214, 0.42)', 'rgba(255, 240, 214, 0.10)', 'rgba(255, 240, 214, 0)']
            : ['rgba(255, 255, 255, 0.85)', 'rgba(255, 255, 255, 0.28)', 'rgba(255, 255, 255, 0)']
        }
        locations={[0, 0.45, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={styles.pillConvexHighlight}
        pointerEvents="none"
      />
      <LinearGradient
        testID="doll-pill-convex-reflect"
        colors={
          mode === 'dark'
            ? ['rgba(245, 178, 78, 0)', 'rgba(245, 178, 78, 0.30)']
            : ['rgba(217, 164, 65, 0)', 'rgba(217, 164, 65, 0.22)']
        }
        locations={[0, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={styles.pillConvexReflect}
        pointerEvents="none"
      />
      {mode === 'light' && <PearlReflections radius={14} kind="control" />}
    </>
  );
}

/** 首页状态卡头像: 有头像图用图, 没有用名字首字占位 (旧版同款逻辑)。 */
function StatusAvatar({
  avatarUrl,
  name,
  size,
  mode,
}: {
  avatarUrl: string | null | undefined;
  name: string;
  size: number;
  mode: ThemeMode;
}) {
  return (
    <StatusCardAuthorAvatar
      avatarUrl={avatarUrl}
      fallbackGlyph={name.trim().slice(0, 1) || 'TA'}
      size={size}
      backgroundColor={mode === 'dark' ? 'rgba(243,211,156,0.22)' : '#F7E7E2'}
      foregroundColor="#704746"
      fallbackFontScale={0.42}
      accessibilityLabel={`${name}的头像`}
    />
  );
}

/** 情绪胶囊: 图标 16 + 标签, 全圆角 (旧版 statusMood 参数)。 */
function StatusMoodPill({
  emotion,
  mode,
  iconSize = 16,
}: {
  emotion: StatusCardDto['emotion'];
  mode: ThemeMode;
  iconSize?: number;
}) {
  const tint = EMOTION_TINTS[emotion];
  const mood = getHomeMood(emotion);
  return (
    <View
      style={[
        styles.statusMoodPill,
        mode === 'dark'
          ? { backgroundColor: tint.darkBg }
          : [styles.pearlMoodPill, { backgroundColor: mood.bg }],
      ]}
    >
      <StatusCardEmotionIcon
        emotion={emotion}
        size={iconSize}
        accessibilityLabel={EMOTION_LABELS[emotion]}
      />
      <Text style={[styles.statusMoodText, { color: mode === 'dark' ? tint.accent : mood.fg }]}>
        {EMOTION_LABELS[emotion]}
      </Text>
    </View>
  );
}

/** 没照片时右侧等大占位: 情绪大图居中, 框尺寸与照片完全一致。 */
function StatusEmotionPlaceholder({
  emotion,
  mode,
  size,
}: {
  emotion: StatusCardDto['emotion'];
  mode: ThemeMode;
  size: number;
}) {
  const tint = EMOTION_TINTS[emotion];
  return (
    <View
      style={[
        styles.statusEmotionPlaceholder,
        mode === 'light' && styles.pearlThumbnail,
        {
          width: size,
          height: size,
          backgroundColor:
            mode === 'dark' ? tint.darkBg : PEARL_GLOW_TOKENS.homeGlass.emotion[emotion][0],
        },
      ]}
    >
      {mode === 'light' && (
        <LinearGradient
          colors={emotion === 'heartbroken' || emotion === 'sad'
            ? ['#DDEDFC', '#BFDCF5', '#CFE6FA']
            : ['rgba(255,255,255,0.08)', getHomeMood(emotion).fg + '1A']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[StyleSheet.absoluteFill, styles.thumbnailFill]}
          pointerEvents="none"
        />
      )}
      {/* Keep the SVG above the absolute gradient on web as well as native. */}
      <View style={styles.thumbnailFace}>
        <StatusCardEmotionIcon
          emotion={emotion}
          size={size * (mode === 'light' ? 0.58 : 0.62)}
          accessibilityLabel={EMOTION_LABELS[emotion]}
        />
      </View>
    </View>
  );
}

export default function HomeScreen() {
  const mode = useThemeMode();
  const tokens = useThemeTokens(mode);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height, width, fontScale } = useWindowDimensions();
  const light = mode === 'light';

  const { reserved: tabBarReserved } = useTabBarLayout(mode);
  const availableHeight = height - insets.top - tabBarReserved;
  const pearl = getPearlHomeLayout(width, fontScale, availableHeight);
  // Dark cards use a wider illustration and a 16 dp title.
  const stacked = light ? pearl.stacked : (width - 32 - 14) / 2 < 96 + 4 * 16 * fontScale || fontScale > 1.15;
  const stackHero = pearl.stackHero || (!light && width < 350);
  const stackActions = width < 350 || fontScale > 1.2;
  const layoutTier: 'tight' | 'compact' | 'roomy' =
    availableHeight < 630 ? 'tight' : availableHeight < 710 ? 'compact' : 'roomy';
  const compact = layoutTier !== 'roomy';
  const sectionGap = light ? pearl.sectionGap : layoutTier === 'tight' ? 12 : layoutTier === 'compact' ? 16 : 22;
  const heroPadV = layoutTier === 'tight' ? 16 : layoutTier === 'compact' ? 22 : 28;
  const quickHeight = light ? pearl.quickHeight : compact ? 110 : 114;
  const noticeHeight = layoutTier === 'tight' ? 60 : layoutTier === 'compact' ? 66 : 72;
  const bottomPad = tabBarReserved + (light || layoutTier !== 'tight' ? 16 : 12);
  const sectionStyle = [styles.sectionBlock, light && { gap: pearl.headingGap }];
  const rowStyle = [styles.pairRow, light && styles.pearlRow, stacked && styles.stacked];
  const halfCardStyle = stacked ? styles.stackedText : styles.halfCardWrap;
  const quickCardStyle = [
    styles.quickCardCompact,
    { minHeight: quickHeight },
    light && styles.pearlQuickCard,
    stacked && styles.growingQuickCard,
  ];
  const headingStyle = [styles.sectionTitle, light && styles.pearlHeading, { color: tokens.textPrimary }];
  const ownerStyle = [styles.statusOwnerName, light && styles.pearlOwner, { color: tokens.textPrimary }];
  const timeStyle = [styles.statusRemaining, light && styles.pearlTime, { color: tokens.textSecondary }];
  const noteStyle = [styles.statusNote, light && styles.pearlNote, { color: tokens.textPrimary }];

  const { user, tier, requestAccess } = useAuth();
  const { couple } = useCouple();
  const device = useDevice();
  const { myState, partnerState, partnerStateKnown, partnerDndEnabled, dndEnabled, refreshDollLight } = useDoll();
  const deviceLinkLabel = getHomeLampBadge(mode, device);
  const partnerLamp = resolvePartnerLamp(tier, partnerState, partnerStateKnown, partnerDndEnabled);
  const myLampLabel = `你 · ${DOLL_LIGHT_META[dndEnabled ? 'dnd' : myState].label}`;
  const { myCard, partnerCard, removeMyCard, refreshStatusCards } = useStatusCards();
  const { capsules } = useCapsules();
  const { messages: partnerMessages } = usePartnerChat();
  const { overlayState, pendingShareInviteId } = useGuardReview();

  const latestPartnerMessage =
    partnerMessages.length > 0 ? partnerMessages[partnerMessages.length - 1] : null;
  const homeNotice = selectHomeNotice({
    tier,
    partnerName: couple?.partnerNickname,
    hasConflictOverlay: overlayState.activePrompt !== null,
    pendingReviewInviteId: pendingShareInviteId,
    capsules,
    latestPartnerMessage,
    viewerUserId: user?.id,
  });

  const handleNoticePress = () => {
    if (homeNotice.route === '/review') {
      const decision = requestAccess('communication_guard', '/review');
      if (decision.outcome !== 'allow') return;
    } else if (homeNotice.route === '/conversation') {
      const decision = requestAccess('partner_chat', '/conversation');
      if (decision.outcome !== 'allow') return;
    } else if (homeNotice.route === '/mediation') {
      const decision = requestAccess('partner_chat', '/mediation');
      if (decision.outcome !== 'allow') return;
    }
    router.push(homeNotice.route as never);
  };

  const [selectedCard, setSelectedCard] = useState<{
    card: StatusCardDto;
    isOwn: boolean;
  } | null>(null);
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [removingCard, setRemovingCard] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void refreshStatusCards();
      void refreshDollLight();
    }, [refreshStatusCards, refreshDollLight]),
  );

  const closeSelectedCard = () => {
    setConfirmingRemove(false);
    setRemoveError(null);
    setSelectedCard(null);
  };
  const layout = getHomeStatusLayout(myCard, partnerCard);

  const isLivePaired = Boolean(
    tier === 'paired' && process.env.EXPO_PUBLIC_API_BASE_URL?.trim(),
  );
  const handleMaMaiShortcut = () => {
    const decision = requestAccess('mamai_chat', '/mamai');
    if (decision.outcome === 'allow') {
      router.push('/mamai' as never);
    }
  };

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          light && styles.pearlScroll,
          {
            gap: sectionGap,
            paddingTop: light ? pearl.top : layoutTier === 'tight' ? 8 : layoutTier === 'compact' ? 12 : 18,
            paddingBottom: bottomPad,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* 1. Top Brand Header */}
        <View style={[styles.headerRow, light && styles.pearlHeader, pearl.stackHero && styles.stacked]}>
          <View style={styles.brandLeft}>
            <View>
              <Text style={[styles.brandTitle, light && styles.pearlBrandTitle, { color: tokens.textPrimary }]}>TimeMate</Text>
              <Text style={[styles.brandSub, light && styles.pearlBrandSub, { color: tokens.textSecondary }]}>
                在意彼此，也照顾自己
              </Text>
            </View>
          </View>

          <View style={styles.headerRight}>
            <View style={[styles.dollStack, light && styles.pearlDollStack]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="查看 TA 的灯语状态"
                accessibilityValue={{ text: partnerLamp.label }}
                hitSlop={light ? 8 : undefined}
                onPress={() => router.push('/doll/light' as never)}
                style={({ pressed }) => [
                  styles.statusPill,
                  pressed && styles.pillPressed,
                  {
                    backgroundColor: tokens.surfaceL1Bg, borderColor: tokens.l1Border,
                  },
                  light && styles.pearlPill,
                ]}
              >
                <PillConvexGlass mode={mode} />
                <DollGlowDot state={partnerLamp.dotState} size={8} />
                <Text numberOfLines={1} style={[styles.pillText, light && styles.pearlPillText, { color: tokens.textSecondary }]}>
                  {partnerLamp.label}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="查看我的灯语状态"
                accessibilityValue={{ text: myLampLabel }}
                hitSlop={light ? 8 : undefined}
                onPress={() => router.push('/doll/light' as never)}
                style={({ pressed }) => [
                  styles.statusPill,
                  pressed && styles.pillPressed,
                  {
                    backgroundColor: tokens.surfaceL1Bg, borderColor: tokens.l1Border,
                  },
                  light && styles.pearlPill,
                ]}
              >
                <PillConvexGlass mode={mode} />
                <DollGlowDot state={myState} dndEnabled={dndEnabled} size={8} />
                <Text numberOfLines={1} style={[styles.pillText, light && styles.pearlPillText, { color: tokens.textPrimary }]}>{myLampLabel}</Text>
              </Pressable>
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="打开麦麦私密对话"
              onPress={handleMaMaiShortcut}
              style={({ pressed }) => [
                styles.mamaiBtn,
                { borderColor: tokens.l1Border, backgroundColor: tokens.mamaiBtnBg },
                light && styles.pearlMaMai,
                light && pressed && styles.pillPressed,
              ]}
            >
              {light && (
                <LinearGradient
                  colors={['rgba(255,252,241,0.62)', 'rgba(255,221,182,0.34)']}
                  style={[StyleSheet.absoluteFill, styles.pearlMaMaiFill]}
                  pointerEvents="none"
                />
              )}
              {light && <PearlReflections radius={14} kind="control" />}
              <Image source={MAMAI_AVATAR} style={styles.mamaiAvatar} resizeMode="contain" />
            </Pressable>
          </View>
        </View>

        {/* 2. Hero Main Card (Surface L3) */}
        <GlassSurface
          level="L3"
          fillGradient={mode === 'light' ? PEARL_GLOW_TOKENS.homeGlass.hero : undefined}
          glassHighlight={mode === 'light'}
          contentStyle={[
            styles.heroCard,
            light
              ? { minHeight: pearl.heroHeight, paddingVertical: 20, paddingHorizontal: pearl.heroPadding, gap: pearl.heroGap }
              : { paddingVertical: heroPadV },
            stackHero && styles.stacked,
          ]}
        >
          <View style={[stackHero ? styles.stackedText : styles.heroLeft, light && styles.pearlHeroLeft]}>
            <View style={styles.heroTextWrap}>
              <Text style={[styles.heroTitle, light && styles.pearlHeroTitle, { color: tokens.textPrimary }]}>
                今天过得怎么样？
              </Text>
              <Text
                style={[styles.heroSub, light && styles.pearlCaption, { color: tokens.textSecondary }]}
              >
                选一张照片和心情，分享你的状态
              </Text>
            </View>
            <PrimaryButton
              height={light ? 40 : 48}
              compact={light}
              label="写下此刻心情"
              accessibilityLabel="写下此刻心情"
              trailingIcon={ChevronRight}
              onPress={() => router.push('/emotion/card' as never)}
              style={light ? styles.pearlHeroCta : styles.heroCtaWrap}
            />
          </View>
          <View style={[styles.heroArtWrap, light && styles.pearlHeroArtWrap]}>
            <Image
              source={AMBIENT_GLOW}
              tintColor={
                mode === 'dark' ? tokens.glowWarmColor : PEARL_GLOW_TOKENS.mood.miss.bg
              }
              style={[styles.heroHalo, { opacity: light ? 0.35 : 0.62 }]}
              resizeMode="contain"
              pointerEvents="none"
            />
            {light && (
              <View pointerEvents="none" style={styles.heroReflections}>
                <Image
                  source={AMBIENT_GLOW}
                  tintColor="#FFF4B4"
                  resizeMode="stretch"
                  accessible={false}
                  style={styles.heroLightPool}
                />
                <View style={styles.heroBlueShadow} />
                <View style={styles.heroCoralShadow} />
              </View>
            )}
            <Image
              source={mode === 'dark' ? HERO_DARK : HERO_LIGHT}
              style={light
                ? [styles.pearlHeroArt, { width: pearl.heroArtWidth, height: pearl.heroArtWidth * 465 / 640 }]
                : [styles.heroArt, compact && styles.heroArtCompact]}
              resizeMode="contain"
              accessible={false}
            />
          </View>
        </GlassSurface>

        {/* 3. Your Status Section (48h TTL) */}
        <View style={sectionStyle}>
          <View style={styles.sectionHeader}>
            <Text style={headingStyle}>你们的状态</Text>
          </View>

          {layout === 'empty' ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="还没有状态卡，点这里写下此刻心情"
              onPress={() => router.push('/emotion/card' as never)}
            >
              <GlassSurface
                level={light ? 'L2' : 'L1'}
                fillGradient={mode === 'light' ? PEARL_GLOW_TOKENS.homeGlass.notice : undefined}
                glassHighlight={mode === 'light'}
                contentStyle={[styles.emptyStatusCard, light && styles.growingStatus]}
              >
                <View><AppIcon name="cloudUpload" mode={mode} size={30} /></View>
                <View style={styles.emptyTextWrap}>
                  <Text style={[styles.emptyTitle, { color: tokens.textPrimary }]}>
                    还没有此刻的状态卡片
                  </Text>
                  <Text style={[styles.emptySub, { color: tokens.textSecondary }]}>
                    {isLivePaired
                      ? '点这里留下一句今天的心情或照片，48 小时后自动下线'
                      : '点这里留下一句今天的心情或照片（本机演示，48 小时后下线，不会同步给 TA）'}
                  </Text>
                </View>
              </GlassSurface>
            </Pressable>
          ) : layout === 'single' ? (
            (() => {
              const activeCard = isStatusCardActive(myCard) ? myCard : partnerCard;
              if (!activeCard) return null;
              const isOwn = activeCard.id === myCard?.id;
              const ownerName = isOwn
                ? user?.nickname?.trim() || '我'
                : couple?.partnerNickname?.trim() || 'TA';
              const ownerAvatarUrl = isOwn ? user?.avatarUrl : couple?.partnerAvatarUrl;
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`查看${ownerName}的状态卡：${EMOTION_LABELS[activeCard.emotion]}`}
                  onPress={() => setSelectedCard({ card: activeCard, isOwn })}
                >
                  <GlassSurface
                    level="L2"
                    fillGradient={
                      mode === 'light'
                        ? PEARL_GLOW_TOKENS.homeGlass.emotion[activeCard.emotion]
                        : undefined
                    }
                    glassHighlight={mode === 'light'}
                    style={light && (activeCard.emotion === 'heartbroken' || activeCard.emotion === 'sad') && styles.mistShadow}
                    contentStyle={[styles.singleStatusCard, light && styles.pearlSingle, stacked && styles.growingStatus]}
                  >
                    {light && (
                      <LinearGradient
                        colors={['rgba(255,255,255,0.10)', 'rgba(255,255,255,0.36)', 'rgba(255,255,255,0)']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 0.92, y: 1 }}
                        style={StyleSheet.absoluteFill}
                        pointerEvents="none"
                      />
                    )}
                    <View style={styles.singleStatusBody}>
                      <View style={styles.statusOwnerRow}>
                        <View style={styles.statusAvatarSingle}>
                          <StatusAvatar
                            avatarUrl={ownerAvatarUrl}
                            name={ownerName}
                            size={30}
                            mode={mode}
                          />
                        </View>
                        <View style={styles.statusOwnerText}>
                          <Text
                            numberOfLines={1}
                            style={ownerStyle}
                          >
                            {ownerName}
                          </Text>
                          <Text
                            numberOfLines={stacked ? undefined : 1}
                            style={timeStyle}
                          >
                            {getRemainingHoursLabel(activeCard)}
                          </Text>
                        </View>
                      </View>
                      <StatusMoodPill emotion={activeCard.emotion} mode={mode} />
                      <Text
                        numberOfLines={2}
                        style={noteStyle}
                      >
                        {activeCard.note}
                      </Text>
                    </View>
                    <View style={styles.statusHeartWrap} pointerEvents="none">
                      <Heart
                        size={22}
                        color={light ? '#E48A11' : '#E4AD67'}
                        strokeWidth={light ? 2.35 : 1.8}
                        style={light ? undefined : styles.statusHeartIcon}
                      />
                    </View>
                    {activeCard.photoUrl ? (
                      <Image
                        accessibilityLabel={`${ownerName}的状态照片`}
                        source={{ uri: activeCard.photoUrl }}
                        style={[styles.singleThumb, light && styles.pearlThumbnail]}
                        resizeMode="cover"
                      />
                    ) : (
                      <StatusEmotionPlaceholder
                        emotion={activeCard.emotion}
                        mode={mode}
                        size={HOME_STATUS_SINGLE_PHOTO_SIZE}
                      />
                    )}
                  </GlassSurface>
                </Pressable>
              );
            })()
          ) : (
            <View style={rowStyle}>
              {[
                {
                  card: myCard,
                  isOwn: true,
                  name: user?.nickname?.trim() || '我',
                  avatarUrl: user?.avatarUrl,
                },
                {
                  card: partnerCard,
                  isOwn: false,
                  name: couple?.partnerNickname?.trim() || 'TA',
                  avatarUrl: couple?.partnerAvatarUrl,
                },
              ].map((item) => {
                if (!item.card) return null;
                const currentCard = item.card;
                return (
                  <Pressable
                    key={currentCard.id}
                    accessibilityRole="button"
                    accessibilityLabel={`查看${item.name}的状态卡：${EMOTION_LABELS[currentCard.emotion]}`}
                    onPress={() => setSelectedCard({ card: currentCard, isOwn: item.isOwn })}
                    style={halfCardStyle}
                  >
                    <GlassSurface
                      level="L2"
                      fillGradient={
                        mode === 'light'
                          ? PEARL_GLOW_TOKENS.homeGlass.emotion[currentCard.emotion]
                          : undefined
                      }
                      glassHighlight={mode === 'light'}
                      contentStyle={[styles.pairStatusCard, light && styles.pearlPair, stacked && styles.growingStatus]}
                    >
                      <View style={styles.pairTopRow}>
                        <View style={[styles.pairLead, light && styles.pearlPairLead]}>
                          <View style={styles.statusOwnerRow}>
                            <StatusAvatar
                              avatarUrl={item.avatarUrl}
                              name={item.name}
                              size={26}
                              mode={mode}
                            />
                            <View style={styles.statusOwnerText}>
                              <Text
                                numberOfLines={1}
                                style={ownerStyle}
                              >
                                {item.name}
                              </Text>
                              {!light && <Text numberOfLines={1} style={timeStyle}>{getRemainingHoursLabel(currentCard)}</Text>}
                            </View>
                          </View>
                          {light && <Text style={timeStyle}>{getRemainingHoursLabel(currentCard)}</Text>}
                          <StatusMoodPill
                            emotion={currentCard.emotion}
                            mode={mode}
                            iconSize={15}
                          />
                        </View>
                        {currentCard.photoUrl ? (
                          <Image
                            accessibilityLabel={`${item.name}的状态照片`}
                            source={{ uri: currentCard.photoUrl }}
                            style={[styles.pairThumb, light && styles.pearlThumbnail]}
                            resizeMode="cover"
                          />
                        ) : (
                          <StatusEmotionPlaceholder
                            emotion={currentCard.emotion}
                            mode={mode}
                            size={HOME_STATUS_PAIR_PHOTO_SIZE}
                          />
                        )}
                      </View>
                      <Text
                        numberOfLines={2}
                        style={noteStyle}
                      >
                        {currentCard.note}
                      </Text>
                    </GlassSurface>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>

        {/* 3.5 MaMai Note Notice Banner (Surface L2, 1 priority item) */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`麦麦小纸条：${homeNotice.body}`}
          onPress={handleNoticePress}
        >
          <GlassSurface
            level="L2"
            fillGradient={mode === 'light' ? PEARL_GLOW_TOKENS.homeGlass.notice : undefined}
            glassHighlight={mode === 'light'}
            borderRadius={light ? 22 : undefined}
            contentStyle={[
              styles.noticeCard,
              light ? [styles.pearlNotice, { minHeight: pearl.noticeHeight }] : { height: noticeHeight },
            ]}
          >
            <Image source={MAMAI_AVATAR} style={styles.noticeAvatar} resizeMode="contain" />
            <View style={styles.noticeBody}>
              <View style={styles.noticeTopRow}>
                <Text style={[styles.noticeLabel, { color: light ? '#B35C07' : tokens.textAccent }]}>
                  {homeNotice.badge}
                </Text>
              </View>
              <Text
                numberOfLines={2}
                style={[styles.noticeText, light && styles.pearlNoticeText, { color: tokens.textPrimary }]}
              >
                {homeNotice.body}
              </Text>
            </View>
            <View><ChevronRight size={16} color={tokens.textSecondary} strokeWidth={light ? 2.4 : 2} /></View>
          </GlassSurface>
        </Pressable>

        {/* 4. Do It Now Row (Compact horizontal 2 half-width cards: Doll Light + Capsule) */}
        <View style={sectionStyle}>
          <View style={[styles.sectionHeader, stacked && styles.wrappingHeading]}>
            <View style={styles.sectionTitleRow}>
              <View style={[styles.sectionAccentBar, { backgroundColor: light ? '#CA740D' : tokens.textAccent }]} />
              <Text style={headingStyle}>现在就做</Text>
            </View>
            <View style={styles.sectionMetaRow}>
              <Text style={[styles.sectionMeta, light && styles.pearlCaption, { color: tokens.textSecondary }]}>
                轻轻开始就好
              </Text>
              <Heart size={13} color={light ? '#E48A11' : tokens.textAccent} strokeWidth={light ? 2.4 : 2} />
            </View>
          </View>

          <View style={rowStyle}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="打开玩偶灯语"
              accessibilityValue={{ text: deviceLinkLabel }}
              onPress={() => router.push('/doll/light' as never)}
              style={halfCardStyle}
            >
              <GlassSurface
                level="L2"
                fillGradient={mode === 'light' ? PEARL_GLOW_TOKENS.homeGlass.doll : undefined}
                glassHighlight={mode === 'light'}
                borderRadius={light ? 22 : undefined}
                contentStyle={quickCardStyle}
              >
                <View style={styles.quickCardLeft}>
                  <View style={styles.quickTitleRow}>
                    <Text style={[styles.quickTitle, light && styles.pearlQuickTitle, { color: tokens.textPrimary }]}>
                      玩偶灯语
                    </Text>
                    <View
                      style={[
                        styles.linkBadgeInline,
                        {
                          backgroundColor:
                            mode === 'dark' ? 'rgba(212,165,112,0.16)' : 'rgba(251,219,174,0.8)',
                          borderColor:
                            mode === 'dark' ? 'rgba(255,224,184,0.18)' : 'transparent',
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.linkBadgeText,
                          light && styles.pearlLinkText,
                          { color: mode === 'dark' ? '#E5C7A3' : tokens.textAccent },
                        ]}
                      >
                        {deviceLinkLabel}
                      </Text>
                    </View>
                  </View>
                  <View
                    style={[
                      styles.quickArrowCircle,
                      {
                        borderColor:
                          mode === 'dark' ? 'rgba(255,232,200,0.18)' : tokens.l1Border,
                        backgroundColor:
                          mode === 'dark' ? 'rgba(255,240,220,0.07)' : tokens.surfaceL1Bg,
                      },
                      light && styles.pearlArrow,
                    ]}
                  >
                    <ChevronRight
                      size={15}
                      color={mode === 'dark' ? 'rgba(255,242,226,0.75)' : tokens.textSecondary}
                      strokeWidth={2.2}
                    />
                  </View>
                </View>
                <View
                  style={[
                    styles.quickArtifactSlot,
                    light && styles.pearlArtifactSlot,
                  ]}
                >
                  <QuickArtifact
                    source={mode === 'dark' ? ARTIFACT_DOLL_DARK : ARTIFACT_DOLL_LIGHT}
                    mode={mode}
                    glowColor={
                      mode === 'light' ? PEARL_GLOW_TOKENS.mood.miss.bg : tokens.glowWarmColor
                    }
                    delayMs={0}
                    size={mode === 'light' ? HOME_ARTIFACT.lightBearIconSize : undefined}
                  />
                </View>
              </GlassSurface>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="打开情感胶囊"
              onPress={() => router.push('/emotion/capsule' as never)}
              style={halfCardStyle}
            >
              <GlassSurface
                level="L2"
                fillGradient={
                  mode === 'light' ? PEARL_GLOW_TOKENS.homeGlass.capsule : undefined
                }
                glassHighlight={mode === 'light'}
                borderRadius={light ? 22 : undefined}
                contentStyle={quickCardStyle}
              >
                <View style={styles.quickCardLeft}>
                  <Text style={[styles.quickTitle, light && styles.pearlQuickTitle, { color: tokens.textPrimary }]}>情感胶囊</Text>
                  <View
                    style={[
                      styles.quickArrowCircle,
                      {
                        borderColor:
                          mode === 'dark' ? 'rgba(255,232,200,0.18)' : tokens.l1Border,
                        backgroundColor:
                          mode === 'dark' ? 'rgba(255,240,220,0.07)' : tokens.surfaceL1Bg,
                      },
                      light && styles.pearlArrow,
                    ]}
                  >
                    <ChevronRight
                      size={15}
                      color={mode === 'dark' ? 'rgba(255,242,226,0.75)' : tokens.textSecondary}
                      strokeWidth={2.2}
                    />
                  </View>
                </View>
                <View style={[styles.quickArtifactSlot, light && styles.pearlArtifactSlot]}>
                  <QuickArtifact
                    source={mode === 'dark' ? ARTIFACT_CAPSULE_DARK : ARTIFACT_CAPSULE_LIGHT}
                    mode={mode}
                    glowColor={
                      mode === 'light' ? PEARL_GLOW_TOKENS.mood.happy.bg : tokens.glowWarmColor
                    }
                    delayMs={HOME_ARTIFACT.staggerMs}
                  />
                </View>
              </GlassSurface>
            </Pressable>
          </View>
        </View>

      </ScrollView>

      {/* Opaque Polaroid Detail Modal (AUDIT-15: old showcase layout) */}
      <Modal
        transparent
        animationType="fade"
        visible={selectedCard !== null && !confirmingRemove}
        onRequestClose={closeSelectedCard}
      >
        <View style={[styles.modalBackdrop, light && detailTheme.scrim]}>
          <Pressable
            accessibilityLabel="关闭状态卡片背景"
            onPress={closeSelectedCard}
            style={StyleSheet.absoluteFill}
          />
          {selectedCard ? (
            <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalWrap}>
              <GlassSurface
                level="L2"
                opaque
                borderRadius={24}
                contentStyle={styles.modalCard}
              >
                <IconButton
                  icon={X}
                  label="收起状态卡片"
                  size={light ? 36 : 30}
                  onPress={closeSelectedCard}
                  style={styles.modalDismissIcon}
                />
                <View style={styles.modalHeader}>
                  <StatusAvatar
                    avatarUrl={
                      selectedCard.isOwn ? user?.avatarUrl : couple?.partnerAvatarUrl
                    }
                    name={
                      selectedCard.isOwn
                        ? user?.nickname?.trim() || '我'
                        : couple?.partnerNickname?.trim() || 'TA'
                    }
                    size={42}
                    mode={mode}
                  />
                  <View style={styles.modalHeaderText}>
                    <Text style={[styles.modalTitle, { color: tokens.textPrimary }]}>
                      {EMOTION_LABELS[selectedCard.card.emotion]}
                    </Text>
                    <Text style={[styles.statusRemaining, { color: tokens.textSecondary }]}>
                      {getRemainingHoursLabel(selectedCard.card)}
                    </Text>
                  </View>
                </View>

                {selectedCard.card.photoUrl ? (
                  <AdaptiveStatusPhoto
                    accessibilityLabel="状态卡片大图"
                    uri={selectedCard.card.photoUrl}
                    maxHeight={340}
                    borderRadius={18}
                  />
                ) : light ? (
                  <View style={[styles.modalMood, { backgroundColor: getHomeMood(selectedCard.card.emotion).bg }]}>
                    <StatusCardEmotionIcon
                      emotion={selectedCard.card.emotion}
                      size={82}
                      accessibilityLabel={EMOTION_LABELS[selectedCard.card.emotion]}
                    />
                  </View>
                ) : null}

                <Text style={[styles.modalNote, { color: tokens.textPrimary }]}>
                  {selectedCard.card.note}
                </Text>
              </GlassSurface>

              <View style={[styles.modalActions, stackActions && styles.stackedActions]}>
                {selectedCard.isOwn ? (
                  <>
                    <DangerButton
                      accessibilityLabel="取消状态"
                      label="取消状态"
                      icon={CircleX}
                      flex={!stackActions}
                      height={48}
                      opaqueFace
                      style={styles.modalActionBtn}
                      onPress={() => setConfirmingRemove(true)}
                    />
                    <SecondaryButton
                      accessibilityLabel="更换状态"
                      label="更换状态"
                      icon={PenLine}
                      flex={!stackActions}
                      height={48}
                      opaqueFace
                      style={styles.modalActionBtn}
                      onPress={() => {
                        closeSelectedCard();
                        router.push('/emotion/card' as never);
                      }}
                    />
                  </>
                ) : (
                  <SecondaryButton
                    accessibilityLabel="关闭状态卡片"
                    label="关闭"
                    flex={!stackActions}
                    height={48}
                    opaqueFace
                    style={styles.modalActionBtn}
                    onPress={closeSelectedCard}
                  />
                )}
              </View>
            </ScrollView>
          ) : null}
        </View>
      </Modal>

      {/* AUDIT-15: two-step confirmation before removing my status card */}
      <Modal
        transparent
        animationType="fade"
        visible={confirmingRemove}
        onRequestClose={() => setConfirmingRemove(false)}
      >
        <View style={[styles.modalBackdrop, light && detailTheme.scrim]}>
          <GlassSurface
            level="L2"
            opaque
            borderRadius={24}
            style={styles.modalOuter}
            contentStyle={styles.modalCard}
          >
            <Text style={[styles.modalTitle, { color: tokens.textPrimary }, light && detailTheme.sectionTitle]}>
              确认取消当前状态？
            </Text>
            <Text style={[styles.modalNote, { color: tokens.textSecondary }]}>
              {isLivePaired
                ? '这只会撤下当前状态卡，48 小时内的历史记录仍会保留在共同回忆中。'
                : '这只会撤下首页的当前状态展示（本机演示），不会同步给 TA。'}
            </Text>
            {removeError ? (
              <Text
                accessibilityRole="alert"
                style={[styles.modalNote, { color: tokens.textSecondary }]}
              >
                {removeError}
              </Text>
            ) : null}
            <View style={[styles.modalActions, stackActions && styles.stackedActions]}>
              <SecondaryButton
                accessibilityLabel="取消撤下"
                label="取消"
                flex={!stackActions}
                height={48}
                style={styles.modalActionBtn}
                onPress={() => setConfirmingRemove(false)}
              />
              <DangerButton
                accessibilityLabel="确认取消状态"
                label="确认取消"
                flex={!stackActions}
                height={48}
                style={styles.modalActionBtn}
                onPress={async () => {
                  if (removingCard) return;
                  setRemovingCard(true);
                  setRemoveError(null);
                  const outcome = await removeMyCard();
                  setRemovingCard(false);
                  if (outcome.status === 'failed') {
                    setRemoveError(outcome.message);
                    return;
                  }
                  closeSelectedCard();
                }}
              />
            </View>
          </GlassSurface>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: {
    paddingHorizontal: 16,
    paddingBottom: 108,
  },
  pearlScroll: { width: '100%', maxWidth: 600, alignSelf: 'center' },
  pearlHeader: { paddingLeft: 2 },
  pearlBrandTitle: { fontSize: 19, lineHeight: 23, letterSpacing: -0.55 },
  pearlBrandSub: { fontSize: 10.5, lineHeight: 16, fontWeight: '600' },
  pearlDollStack: { paddingVertical: 8, marginVertical: -8 },
  pearlPill: {
    height: 'auto',
    minWidth: 98,
    minHeight: 29,
    paddingVertical: 3,
    backgroundColor: 'rgba(255,248,239,0.78)',
    borderColor: 'rgba(255,255,255,0.98)',
    boxShadow: '0px 4px 7px rgba(196,121,50,0.16), inset 0px 0px 3px rgba(255,255,255,0.82)',
  },
  pearlPillText: { fontSize: 12, lineHeight: 18, fontWeight: '700' },
  pearlMaMai: {
    overflow: 'visible', borderRadius: 14,
    backgroundColor: 'rgba(255,235,201,0.68)', borderColor: '#FFFFFF',
    boxShadow: '0px 4px 7px rgba(211,127,45,0.18), inset 0px 0px 4px rgba(255,255,255,0.7)',
  },
  pearlMaMaiFill: { borderRadius: 13 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  brandTitle: { fontSize: 26, lineHeight: 32, fontWeight: '700' },
  brandSub: { fontSize: 13, lineHeight: 20 },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dollStack: { gap: 6 },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingLeft: 10,
    paddingRight: 12,
    minHeight: 30,
    overflow: 'visible',
  },
  pillPressed: { opacity: 0.75, transform: [{ scale: 0.985 }] },
  pillConvexHighlight: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: '62%',
    borderTopLeftRadius: 999,
    borderTopRightRadius: 999,
  },
  pillConvexReflect: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '45%',
    borderBottomLeftRadius: 999,
    borderBottomRightRadius: 999,
  },
  pillText: { fontSize: 11, fontWeight: '600' },
  mamaiBtn: {
    width: 46,
    height: 46,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    overflow: 'hidden',
    paddingBottom: 3,
  },
  mamaiAvatar: { width: 34, height: 34 },
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    gap: 12,
  },
  heroLeft: { flex: 1, gap: 12 },
  heroTextWrap: { gap: 6 },
  heroTitle: { fontSize: 18, fontWeight: '700', lineHeight: 25 },
  heroSub: { fontSize: 12, fontWeight: '400', lineHeight: 18 },
  heroCtaWrap: { width: 200, maxWidth: '100%' },
  heroArtWrap: { alignItems: 'center', justifyContent: 'center' },
  heroHalo: { position: 'absolute', width: 210, height: 210 },
  heroArt: { width: 110, height: 82 },
  pearlHeroLeft: { gap: 10, paddingTop: 5 },
  pearlHeroTitle: { fontSize: 15, lineHeight: 22 },
  pearlCaption: { fontWeight: '600', fontSize: 11.6 },
  pearlHeroCta: { alignSelf: 'flex-start', minWidth: 126, paddingVertical: 2, marginLeft: -2 },
  pearlHeroArtWrap: { paddingTop: 4 },
  pearlHeroArt: {
    filter: 'saturate(1.1) brightness(1.025)',
  },
  heroReflections: {
    position: 'absolute', bottom: 4, width: '91%', height: 2,
    flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center',
  },
  heroLightPool: { position: 'absolute', width: 290, height: 32 },
  heroBlueShadow: {
    width: '26%', height: 2, borderRadius: 30,
    boxShadow: '0px 2px 6px 2px rgba(76,69,96,0.4), 0px 10px 12px 6px rgba(86,108,142,0.19)',
  },
  heroCoralShadow: {
    width: '26%', height: 2, borderRadius: 30,
    boxShadow: '0px 2px 6px 2px rgba(207,88,37,0.45), 0px 11px 12px 6px rgba(223,104,80,0.19)',
  },
  stacked: { flexDirection: 'column', gap: 12 },
  // A zero flex basis collapses a stacked card's touch target on the Web.
  stackedText: { alignSelf: 'stretch' },
  artifactWrap: { alignItems: 'center', justifyContent: 'center' },
  artifactHalo: { position: 'absolute' },
  artifactShadow: { position: 'absolute', width: 136, height: 29, opacity: 0.33 },
  pearlArtifact: { filter: 'saturate(1.12) contrast(1.04)' },
  heroArtCompact: { width: 110, height: 82 },
  sectionBlock: { gap: 14 },
  pearlHeading: { fontSize: 16.5 },
  pearlRow: { gap: 12 },
  wrappingHeading: { flexWrap: 'wrap', rowGap: 4 },
  growingStatus: { height: 'auto', minHeight: HOME_STATUS_CARD_HEIGHT },
  growingQuickCard: { minHeight: 112 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  sectionTitle: { fontSize: 18, lineHeight: 26, fontWeight: '700' },
  sectionMeta: { fontSize: 12, lineHeight: 18 },
  sectionMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  // 空/单/双三态同一固定高: 发没发卡下方模块都不跳。
  emptyStatusCard: {
    height: HOME_STATUS_CARD_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 12,
  },
  emptyTextWrap: { flex: 1, gap: 3 },
  emptyTitle: { fontSize: 16, lineHeight: 24, fontWeight: '600' },
  emptySub: { fontSize: 13, lineHeight: 20 },
  singleStatusCard: {
    height: HOME_STATUS_CARD_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 12,
  },
  singleStatusBody: { flex: 1, gap: 6 },
  pearlSingle: { paddingVertical: 7 },
  pearlOwner: { fontSize: 12.5, lineHeight: 17 },
  pearlTime: { fontSize: 10.5, lineHeight: 15, fontWeight: '600' },
  pearlNote: { fontSize: 11.5, lineHeight: 17, fontWeight: '600' },
  pearlPair: { paddingHorizontal: 9, paddingVertical: 6, gap: 4 },
  pearlPairLead: { gap: 2 },
  statusOwnerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statusAvatarSingle: { width: 30, height: 30 },
  statusOwnerText: { flex: 1, gap: 1 },
  statusOwnerName: { fontSize: 14, lineHeight: 20, fontWeight: '700' },
  statusMoodPill: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: 8,
    minHeight: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  statusMoodText: { fontSize: 12, lineHeight: 18, fontWeight: '700' },
  pearlMoodPill: {
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.88)',
    boxShadow: '0px 2px 5px rgba(77,111,145,0.10), inset 0px 1px 3px rgba(255,255,255,0.42)',
  },
  statusHeartWrap: {
    width: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusHeartIcon: { transform: [{ rotate: '-10deg' }], opacity: 0.9 },
  singleThumb: {
    width: HOME_STATUS_SINGLE_PHOTO_SIZE,
    height: HOME_STATUS_SINGLE_PHOTO_SIZE,
    borderRadius: 14,
  },
  statusEmotionPlaceholder: {
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pearlThumbnail: {
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.91)',
    boxShadow: '0px 2px 4px rgba(91,124,156,0.08), inset 0px 1px 4px rgba(255,255,255,0.32)',
  },
  thumbnailFill: { borderRadius: 13 },
  thumbnailFace: { zIndex: 1 },
  mistShadow: {
    boxShadow: '0 8px 16px rgba(83,126,168,0.18), 0 3px 5px rgba(87,138,185,0.11)',
  },
  statusRemaining: { fontSize: 12, lineHeight: 18 },
  statusNote: { fontSize: 13, lineHeight: 20 },
  pairRow: {
    flexDirection: 'row',
    gap: 14,
  },
  halfCardWrap: { flex: 1 },
  pairStatusCard: {
    height: HOME_STATUS_CARD_HEIGHT,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  pairTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  pairLead: { flex: 1, gap: 6 },
  pairThumb: {
    width: HOME_STATUS_PAIR_PHOTO_SIZE,
    height: HOME_STATUS_PAIR_PHOTO_SIZE,
    borderRadius: 14,
  },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionAccentBar: { width: 3, height: 16, borderRadius: 2 },
  noticeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 12,
  },
  noticeAvatar: { width: 36, height: 36 },
  pearlNotice: { paddingVertical: 6, gap: 10 },
  pearlNoticeText: { fontWeight: '700' },
  noticeBody: { flex: 1, gap: 3 },
  noticeTopRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  noticeLabel: { fontSize: 12, lineHeight: 18, fontWeight: '700' },
  noticeText: { fontSize: 13, lineHeight: 18 },
  quickCardCompact: {
    flexDirection: 'row',
    alignItems: 'stretch',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingLeft: 14,
    paddingRight: 8,
  },
  quickCardLeft: {
    flex: 1,
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingVertical: 2,
  },
  quickTitleRow: {
    gap: 5,
    alignItems: 'flex-start',
  },
  linkBadgeInline: {
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  linkBadgeText: { fontSize: 10, fontWeight: '600' },
  quickArrowCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickArtifactSlot: {
    justifyContent: 'flex-end',
    alignItems: 'flex-end',
    width: HOME_ARTIFACT.iconSize,
  },
  pearlQuickCard: { paddingRight: 15 },
  pearlQuickTitle: { fontSize: 14.5, lineHeight: 20 },
  pearlLinkText: { fontSize: 10.5, fontWeight: '700', lineHeight: 14 },
  pearlArrow: {
    width: 28, height: 28, borderColor: '#FFFFFF',
    backgroundColor: 'rgba(255,252,246,0.43)',
    boxShadow: '0px 3px 4px rgba(177,114,53,0.13), inset 0px 0px 3px rgba(226,193,166,0.26)',
  },
  pearlArtifactSlot: { width: 64, alignItems: 'center' },
  quickTitle: { fontSize: 16, lineHeight: 24, fontWeight: '700' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(10,6,3,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  modalOuter: { width: '100%', maxWidth: 340 },
  modalScroll: { width: '100%', maxWidth: 392, maxHeight: '92%', flexGrow: 0 },
  modalWrap: { paddingHorizontal: 16, paddingVertical: 18, gap: 16 },
  modalMood: { minHeight: 140, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  modalCard: { padding: 20, gap: 14 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingRight: 34 },
  modalDismissIcon: {
    position: 'absolute',
    top: 12,
    right: 12,
    zIndex: 3,
  },
  modalEmotionIcon: { width: 40, height: 40 },
  modalHeaderText: { flex: 1, gap: 2 },
  modalTitle: { fontSize: 16, fontWeight: '700' },
  modalNote: { fontSize: 15, lineHeight: 22 },
  modalActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stackedActions: { flexDirection: 'column', alignItems: 'stretch' },
  // AUDIT-15: detail/confirm actions are 48dp solid shared buttons.
  modalActionBtn: { height: 48 },
});
