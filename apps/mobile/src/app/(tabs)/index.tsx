import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as ExpoRouter from 'expo-router';
import { type Href, router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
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
import { BreathingFeatheredAsset } from '@/components/ui/BreathingFeatheredAsset';
import { GlassCard } from '@/components/ui/GlassCard';
import { MaMaiAvatar, UserAvatar } from '@/components/UserAvatar';
import { TimeMateBrandMark } from '@/components/TimeMateBrandMark';
import Reanimated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg';

import { useDollBreathClock } from '@/doll/breathClock';
import { breathGainAt, missPulseGainAt } from '@/doll/DollBigHeart';
import { useDoll } from '@/doll/DollProvider';
import {
  DOLL_MISS_EVENT_DURATION_MS,
  type DollPresenceState,
} from '@/doll/protocol';
import { resolveEmotion } from '@/prototype/fixtures';
import type { Emotion, StatusCard } from '@/prototype/types';
import { usePrototype } from '@/prototype/PrototypeContext';
import { colors, fonts, radius, spacing, typeScale } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';

const HERO_SCENE_DARK = require('../../../assets/home/hero-scene-dark.png');
const HERO_SCENE_LIGHT = require('../../../assets/home/hero-scene-light.png');
// P2：未抠图原图裁切（512×512，见 .scratch/ui-polish/p0-p1.md）。
// V2：深色三张实体图（小熊/日记本/台灯）已外围连通域软羽化去底
// （RGBA，底色透明，五官完整；原图备份见 .scratch/ui-polish-v2/
// asset-backup/）。v4 fixup B：深色胶囊与浅色四张同样转透明底
// RGBA（原图备份 .scratch/ui-polish-v4/asset-backup/），深浅统一
// normal 渲染，不再靠混合模式融底（Web 端混合不生效露方形鬼影）。
// 旧的硬阈值抠图 PNG/WebP 已删除。
const ARTIFACT_DOLL_BEAR_LAMP = require('../../../assets/home/artifact-doll-bear-lamp-light.png');
const ARTIFACT_DOLL_BEAR_LAMP_DARK = require('../../../assets/home/artifact-doll-bear-lamp-dark.png');
const ARTIFACT_CAPSULE_3D = require('../../../assets/home/artifact-capsule-light.png');
const ARTIFACT_CAPSULE_DARK = require('../../../assets/home/artifact-capsule-dark.png');
const ARTIFACT_DIARY_3D = require('../../../assets/home/artifact-diary-light.png');
const ARTIFACT_DIARY_DARK = require('../../../assets/home/artifact-diary-dark.png');
const ARTIFACT_ROOM_LAMP_3D = require('../../../assets/home/artifact-room-lamp-light.png');
const ARTIFACT_ROOM_LAMP_DARK = require('../../../assets/home/artifact-room-lamp-dark.png');

export const quickEntries: readonly {
  title: string;
  badge?: string;
  route: Href;
  artifactLight: ImageSourcePropType;
  artifactDark: ImageSourcePropType;
  glowColor: string;
  /** timemate_agent.md 推荐的深色光晕透明度（四项均为 0.22）。 */
  glowOpacity: number;
  breathing: boolean;
}[] = [
  {
    title: '玩偶灯语',
    badge: '联动',
    route: '/doll/light' as Href,
    artifactLight: ARTIFACT_DOLL_BEAR_LAMP,
    artifactDark: ARTIFACT_DOLL_BEAR_LAMP_DARK,
    glowColor: '#FFAE52',
    glowOpacity: 0.22,
    breathing: true,
  },
  {
    title: '情感胶囊',
    badge: '联动',
    route: '/emotion/capsule',
    artifactLight: ARTIFACT_CAPSULE_3D,
    artifactDark: ARTIFACT_CAPSULE_DARK,
    glowColor: '#FFC270',
    glowOpacity: 0.22,
    breathing: true,
  },
  {
    title: '私密日记',
    route: '/emotion/diary',
    artifactLight: ARTIFACT_DIARY_3D,
    artifactDark: ARTIFACT_DIARY_DARK,
    glowColor: '#FF9E44',
    glowOpacity: 0.22,
    breathing: true,
  },
  {
    title: '沉浸房间',
    route: '/room',
    artifactLight: ARTIFACT_ROOM_LAMP_3D,
    artifactDark: ARTIFACT_ROOM_LAMP_DARK,
    glowColor: '#FFB864',
    glowOpacity: 0.22,
    breathing: true,
  },
];


/**
 * 进页/聚焦刷新（同 diary 先例）：Jest 的 expo-router mock 没有
 * useFocusEffect 时退回 mount effect，真机走聚焦回调。
 */
function useFallbackFocusEffect(effect: () => void) {
  useEffect(effect, [effect]);
}

const useOptionalFocusEffect: (effect: () => void) => void =
  (ExpoRouter as { useFocusEffect?: (effect: () => void) => void })
    .useFocusEffect ?? useFallbackFocusEffect;

/** 把 #RRGGBB 灯语色转成带透明度的同色，用于胶囊灯点散光层。 */

const PILL_GLOW_SIZE = 40;

function setPillSharedValue(shared: SharedValue<number>, next: number): void {
  shared.value = next;
}

/**
 * 首页胶囊灯点（票05/07）：与灯语页字面共用全局呼吸时钟单例
 * （统一 4s 同相位、下限 0.15 由 breathGainAt 保证），守夜黑点
 * 无光，失联灰，想念事件走双脉波形 8s 后回状态色。
 */
function DollPillDot({
  state,
  color,
  coreBorderColor,
  side,
}: {
  state: DollPresenceState;
  color: string;
  coreBorderColor: string;
  /** 双端胶囊左 TA / 右你；testID 与 SVG 渐变 id 按侧隔离防串色。 */
  side: 'left' | 'right';
}) {
  const breath = useDollBreathClock();
  const missProgress = useSharedValue(-1);

  useEffect(() => {
    if (state !== 'miss') {
      cancelAnimation(missProgress);
      setPillSharedValue(missProgress, -1);
      return undefined;
    }
    if (process.env.JEST_WORKER_ID) {
      setPillSharedValue(missProgress, 0.1);
      return undefined;
    }
    setPillSharedValue(missProgress, 0);
    setPillSharedValue(
      missProgress,
      withTiming(1, { duration: DOLL_MISS_EVENT_DURATION_MS, easing: Easing.linear }),
    );
    return () => cancelAnimation(missProgress);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const glowStyle = useAnimatedStyle(() => {
    const gain =
      state === 'dnd'
        ? 0
        : state === 'miss' && missProgress.value >= 0
          ? missPulseGainAt(missProgress.value * DOLL_MISS_EVENT_DURATION_MS)
          : breathGainAt(breath.value);
    return {
      opacity: 0.9 * gain,
      transform: [{ scale: 0.85 + 0.35 * gain }],
    };
  });
  const coreStyle = useAnimatedStyle(() => {
    const gain =
      state === 'dnd'
        ? 0
        : state === 'miss' && missProgress.value >= 0
          ? missPulseGainAt(missProgress.value * DOLL_MISS_EVENT_DURATION_MS)
          : breathGainAt(breath.value);
    return {
      opacity: state === 'dnd' ? 1 : Math.min(1, 0.35 + 0.65 * gain),
      transform: [{ scale: 0.92 + 0.16 * gain }],
    };
  });

  return (
    <View style={styles.dollLedWrap}>
      <Reanimated.View
        testID={`doll-pill-glow-${side}`}
        pointerEvents="none"
        style={[styles.dollLedGlow, glowStyle]}
      >
        <Svg width={PILL_GLOW_SIZE} height={PILL_GLOW_SIZE} viewBox="0 0 40 40">
          <Defs>
            <RadialGradient id={`dollPillGlow-${side}`} cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor={color} stopOpacity={0.78} />
              <Stop offset="22%" stopColor={color} stopOpacity={0.45} />
              <Stop offset="45%" stopColor={color} stopOpacity={0.22} />
              <Stop offset="72%" stopColor={color} stopOpacity={0.05} />
              <Stop offset="100%" stopColor={color} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Ellipse cx={20} cy={20} rx={20} ry={20} fill={`url(#dollPillGlow-${side})`} />
        </Svg>
      </Reanimated.View>
      <Reanimated.View
        testID={`doll-pill-dot-${side}`}
        pointerEvents="none"
        style={[
          styles.dollLedDot,
          {
            backgroundColor: color,
            borderColor: state === 'dnd' ? coreBorderColor : 'transparent',
          },
          coreStyle,
        ]}
      />
    </View>
  );
}

export default function HomeScreen() {
  const { isDark, colors: themeColors, theme } = useTheme();
  const { myMeta, partnerMeta, refresh } = useDoll();
  // 首页胶囊双端（Williams 定）：左端 TA（partnerMeta 派生优先级
  // 想念>守夜>有效态，访客态失联灰）、右端你（myMeta 本机选中态），
  // 双灯同一呼吸时钟同相位各按状态色散光，想念侧粉色双脉。
  const pillLeftState = partnerMeta.state;
  const pillRightState = myMeta.state;
  // 进首页/聚焦拉一次 partner（WS 正常也拉），过期状态不长期停留。
  useOptionalFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );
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
          <TimeMateBrandMark size={44} goldBorder />
          <View>
            <Text style={[styles.brandName, { color: themeColors.ink }]}>
              TimeMate
            </Text>
            <Text
              numberOfLines={1}
              style={[styles.brandLine, { color: themeColors.inkSoft }]}
            >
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
                borderColor: isDark
                  ? 'rgba(255, 224, 170, 0.38)'
                  : 'rgba(217, 164, 65, 0.45)',
                shadowColor: isDark ? '#000000' : '#D9A441',
                shadowOpacity: isDark ? 0.35 : 0.18,
              },
              pressed && styles.pressed,
            ]}
          >
            {/* 玻璃质感：垂直渐变（勿对角，防原生 banding）+ 顶部高光线
                + 底部内阴影线，深浅双模式。 */}
            <LinearGradient
              testID="doll-pill-glass"
              pointerEvents="none"
              colors={
                isDark
                  ? [
                      'rgba(255, 240, 220, 0.30)',
                      'rgba(120, 88, 58, 0.34)',
                      'rgba(43, 30, 21, 0.62)',
                    ]
                  : [
                      'rgba(255, 255, 255, 0.92)',
                      'rgba(255, 248, 236, 0.55)',
                      'rgba(252, 233, 205, 0.55)',
                    ]
              }
              locations={[0, 0.45, 1]}
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <LinearGradient
              testID="doll-pill-glass-sheen"
              pointerEvents="none"
              colors={
                isDark
                  ? ['rgba(255, 246, 228, 0.42)', 'rgba(255, 246, 228, 0)']
                  : ['rgba(255, 255, 255, 0.98)', 'rgba(255, 255, 255, 0)']
              }
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
              style={styles.dollPillSheen}
            />
            <LinearGradient
              testID="doll-pill-glass-reflect"
              pointerEvents="none"
              colors={
                isDark
                  ? ['rgba(255, 196, 120, 0)', 'rgba(255, 196, 120, 0.20)']
                  : ['rgba(255, 214, 150, 0)', 'rgba(255, 214, 150, 0.34)']
              }
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
              style={styles.dollPillReflect}
            />
            <View
              testID="doll-pill-glass-rim"
              pointerEvents="none"
              style={[
                styles.dollPillRim,
                {
                  borderColor: isDark
                    ? 'rgba(255, 232, 190, 0.55)'
                    : 'rgba(255, 255, 255, 0.95)',
                },
              ]}
            />
            <View
              pointerEvents="none"
              style={[
                styles.dollPillTopHighlight,
                {
                  backgroundColor: isDark
                    ? 'rgba(255, 240, 214, 0.55)'
                    : 'rgba(255, 255, 255, 0.95)',
                },
              ]}
            />
            <View
              pointerEvents="none"
              style={[
                styles.dollPillBottomShade,
                {
                  backgroundColor: isDark
                    ? 'rgba(0, 0, 0, 0.28)'
                    : 'rgba(196, 152, 102, 0.20)',
                },
              ]}
            />
            <DollPillDot
              side="left"
              state={pillLeftState}
              color={theme.dollLights[pillLeftState]}
              coreBorderColor={theme.border.subtle}
            />
            <Text
              numberOfLines={1}
              style={[
                styles.dollOnlineText,
                { color: isDark ? '#F3CC8E' : '#5E4B3A' },
              ]}
            >
              {`TA·${partnerMeta.label}`}
            </Text>
            <Ionicons
              testID="doll-pill-heart"
              name="heart"
              size={11}
              color={isDark ? 'rgba(255, 178, 160, 0.85)' : 'rgba(214, 120, 110, 0.80)'}
              style={styles.dollPillHeart}
            />
            <Text
              numberOfLines={1}
              style={[
                styles.dollOnlineText,
                { color: isDark ? '#F3CC8E' : '#5E4B3A' },
              ]}
            >
              {`你·${myMeta.label}`}
            </Text>
            <DollPillDot
              side="right"
              state={pillRightState}
              color={theme.dollLights[pillRightState]}
              coreBorderColor={theme.border.subtle}
            />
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
                    // v4 fixup2/3：浅色暖金边 + 轻暖金投影，底色淡淡浅主题色。
                    backgroundColor: '#FCEFD9',
                    borderWidth: 1,
                    borderColor: 'rgba(217, 164, 65, 0.55)',
                    shadowColor: '#D9A441',
                    shadowOpacity: 0.22,
                    shadowRadius: 8,
                    shadowOffset: { width: 0, height: 2 },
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
          level={3}
          // Hero 鬼影（Hero ghost slab）：与 quickTile 同一根因——外层
          // minHeight:186 大于内层内容 153，底部 31dp 死区在原生上露成
          // 鬼影；fillHeight 让描边层与内层逐级撑满外层（Hero 无
          // Pressable 包裹，不用外层 flex:1）。
          fillHeight
          testID="home-hero-card"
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
              选一张照片和心情，分享你的状态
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
          <View style={[styles.heroArt, compact && styles.heroArtCompact]}>
            <BreathingFeatheredAsset
              accessibilityLabel="TimeMate 双玩偶与金色爱心"
              source={isDark ? HERO_SCENE_DARK : HERO_SCENE_LIGHT}
              width={compact ? 140 : 156}
              height={compact ? 114 : 128}
              resizeMode="contain"
              glowColor="#FFBA6B"
              glowOpacity={isDark ? 0.28 : 0.16}
              breathing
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
              {/* P4：有态状态卡与空态统一，去掉旧 innerOverlay 的强光对角渐变
                  （浅色 0.42）与左下光斑（浅色 0.55），只留 L2 均匀玻璃底。 */}
              <GlassCard
                variant="secondary"
                level={2}
                style={[
                  styles.statusCard,
                  // 双人卡半宽：横向内边距 12（而非 16），把宽度让给名字列，
                  // 否则 3 字名字只剩约 33px 会被截成 2 字；单人卡保持 16。
                  !isSingleStatusCard && styles.statusCardPair,
                  compact && styles.statusCardCompact,
                ]}
              >
                {isSingleStatusCard ? (
                <View style={styles.statusCardSingleRow}>
                  <View
                    style={[
                      styles.statusCardMain,
                      compact && styles.statusCardMainCompact,
                    ]}
                  >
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
                    <View
                      style={[
                        styles.statusCardPairLead,
                        compact && styles.statusCardPairLeadCompact,
                      ]}
                    >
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
                level={2}
                fillHeight
                style={[
                  styles.statusEmpty,
                  compact && styles.statusEmptyCompact,
                ]}
              >
                {/* P4 空态：去掉旧 innerOverlay 的强光渐变/左下光斑，改用柔和均匀的 L2 玻璃底；
                    云朵图标用低饱和暖金（ui.md §4.1）。 */}
                <Ionicons
                  name="cloud-upload-outline"
                  size={21}
                  color={isDark ? '#C99D66' : '#C98A42'}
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
                level={2}
                fillHeight
                testID={`home-quick-tile-${entry.title}`}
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
                  <BreathingFeatheredAsset
                    source={isDark ? entry.artifactDark : entry.artifactLight}
                    size={compact ? 60 : 72}
                    resizeMode="contain"
                    // v4 fixup B：八张资产均为透明底，深浅统一 normal。
                    // 尺寸保持 72（60 紧凑），agent.md 的 88–94 会超出
                    // 104 高的卡片，与标题重叠，故不采用。
                    blendMode="normal"
                    glowColor={isDark || entry.badge ? entry.glowColor : undefined}
                    glowOpacity={isDark ? entry.glowOpacity : 0.2}
                    breathing={entry.breathing}
                    // V2 双层呼吸错峰：0 / 650 / 1300 / 1950ms。
                    delayMs={idx * 650}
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
    flexShrink: 1,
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
    gap: 4,
    paddingHorizontal: 9,
    minHeight: 34,
    borderRadius: radius.pill,
    borderWidth: 1,
    overflow: 'hidden',
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  dollPillTopHighlight: {
    position: 'absolute',
    top: 1,
    left: 14,
    right: 14,
    height: 1,
    borderRadius: 1,
  },
  dollPillBottomShade: {
    position: 'absolute',
    bottom: 1,
    left: 14,
    right: 14,
    height: 1,
    borderRadius: 1,
  },
  dollPillSheen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '58%',
  },
  dollPillReflect: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: '46%',
  },
  dollPillRim: {
    position: 'absolute',
    top: 1,
    left: 1,
    right: 1,
    bottom: 1,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  dollPillHeart: {
    marginHorizontal: 1,
  },
  dollLedWrap: {
    width: 12,
    height: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // 显式居中：(12-40)/2=-14，光中心与灯点几何中心严格重合；
  // 无 shadow/borderRadius 圆盘，散光只靠径向渐变羽化到透明。
  dollLedGlow: {
    position: 'absolute',
    width: PILL_GLOW_SIZE,
    height: PILL_GLOW_SIZE,
    left: -14,
    top: -14,
  },
  dollLedDot: {
    position: 'absolute',
    left: 2.5,
    top: 2.5,
    width: 7,
    height: 7,
    borderRadius: 4,
    borderWidth: 1,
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
    minHeight: 186,
    paddingHorizontal: spacing.x5,
    paddingVertical: spacing.x4,
  },
  heroCompact: {
    minHeight: 166,
  },
  heroHalo: {
    position: 'absolute',
    right: -12,
    top: -14,
  },
  heroCopy: {
    width: '62%',
    // §五.6 孤字修正：16 字原版副标题在 390 宽屏实测断行 16+1（Web 每字
    // 约 11.1px、原生 11.5px，178px 文本宽一行能放 15–16 字），maxWidth
    // 182 兜不住；改缩短文案为 14 字「选一张照片和心情，分享你的状态」，
    // 14×11.5=161px，在 375/390/412 三档均为单行，无孤字。maxWidth 182
    // 保留作兜底；标题 8 字 176px 仍可单行放下。
    maxWidth: 182,
    paddingRight: 4,
    zIndex: 3,
    gap: spacing.x2,
  },
  heroTitle: {
    fontFamily: fonts.display,
    fontSize: 22,
    lineHeight: 30,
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
    maxWidth: '94%',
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
    right: 8,
    bottom: 10,
    zIndex: 1,
  },
  heroArtCompact: {
    right: 6,
    bottom: 8,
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
  // §三：minHeight 120 + 对称内边距 16/14，取代原来贴底的 96/8。
  statusCard: {
    minHeight: 120,
    paddingHorizontal: spacing.x4,
    paddingVertical: 14,
    gap: 8,
  },
  // 双人卡半宽：横向内边距 12（而非 16），把宽度让给名字列。
  statusCardPair: {
    paddingHorizontal: spacing.x3,
  },
  // compact（height<760）：单人内容高约 85 + 上下 10×2 = 105；
  // 照片同步缩到 76，避免整页在 667 高设备上溢出。
  statusCardCompact: {
    minHeight: 100,
    paddingVertical: 10,
    gap: 6,
  },
  statusCardSingleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.x3,
  },
  statusCardMain: {
    flex: 1,
    gap: 8,
  },
  statusCardMainCompact: {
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
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  statusCardPairLead: {
    flex: 1,
    gap: 8,
  },
  statusCardPairLeadCompact: {
    gap: 6,
  },
  statusEmpty: {
    minHeight: 120,
    paddingHorizontal: spacing.x4,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x3,
  },
  // compact 下空态保持 86：120 会把 667 高设备的第二行功能卡
  // 顶进悬浮 TabBar 下方（实测约 31px 被遮），空态不需要 120 高。
  statusEmptyCompact: {
    minHeight: 86,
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
  // §三：右侧照片 88×88，borderRadius 14；compact 下等比缩到 76
  //（单人内容高 85，88 在 compact 下不溢出，但为给整页留出 667 高
  // 设备的余量仍缩小；双人照片半宽放不下 88，保持 60/52）。
  statusPhotoSingle: {
    width: 88,
    height: 88,
    borderRadius: 14,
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
    // 首页功能卡鬼影（home tile ghost slab）：外层 flex:1 让卡片填满
    // 被九宫格行拉伸后的 Pressable（同行有更高卡时行高拉长 Pressable，
    // 外层不跟会留空隙）；配合 fillHeight，描边层与内层沿外层→描边→
    // 内层逐级撑满，消掉外层 minHeight:104 与内层内容 68 之间的 34dp 死区。
    flex: 1,
    minHeight: 104,
    paddingHorizontal: spacing.x3,
    paddingVertical: spacing.x3,
    justifyContent: 'space-between',
  },
  quickTileCompact: {
    minHeight: 88,
    paddingVertical: spacing.x2,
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
    zIndex: 3,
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
    zIndex: 3,
  },
  quickArtifactWrap: {
    position: 'absolute',
    right: 6,
    bottom: 6,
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
