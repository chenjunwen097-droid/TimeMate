import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  Animated,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/AuthContext';
import {
  PageHeader,
  PrimaryButton,
  Screen,
  SecondaryButton,
} from '@/components/AppChrome';
import { EmotionIcon } from '@/components/EmotionIcon';
import { AdaptiveStatusPhoto } from '@/components/AdaptiveStatusPhoto';
import { SunsetScene } from '@/components/Illustrations';
import { UserAvatar } from '@/components/UserAvatar';
import { emotions, resolveEmotion } from '@/prototype/fixtures';
import { usePrototype } from '@/prototype/PrototypeContext';
import { fonts, radius, shadow, spacing, type ThemeColors, typeScale } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';

export default function CardPreviewScreen() {
  const { colors: themeColors } = useTheme();
  const styles = useMemo(() => createStyles(themeColors), [themeColors]);
  const {
    selectedEmotion,
    cardNote,
    statusPhotoSelected,
    statusPhotoUri,
    publishStatusCard,
    currentStatusCard,
    statusSyncState,
  } = usePrototype();
  const isLocalPreview = statusSyncState === 'fixture';
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const compact = height < 760;
  const [publishing, setPublishing] = useState(false);
  const [sealedBanner, setSealedBanner] = useState(false);
  const [publishedSnapshot, setPublishedSnapshot] = useState<{
    emotion: (typeof emotions)[number];
    note: string;
    hasPhoto: boolean;
    photoUri: string | null;
  } | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);

  const [cardScale] = useState(() => new Animated.Value(1));
  const [cardTranslateY] = useState(() => new Animated.Value(0));
  const [cardOpacity] = useState(() => new Animated.Value(1));
  const [tapeScale] = useState(() => new Animated.Value(1));
  const [flashOpacity] = useState(() => new Animated.Value(0));

  const emotion =
    publishedSnapshot?.emotion ?? resolveEmotion(selectedEmotion);
  const displayHasPhoto = publishedSnapshot?.hasPhoto ?? statusPhotoSelected;
  const displayPhotoUri =
    publishedSnapshot?.photoUri ??
    statusPhotoUri ??
    currentStatusCard?.photoUrl ??
    null;
  const displayNote =
    publishedSnapshot?.note ?? (cardNote || '今天的心情，想让你知道。');
  const ownerName =
    currentStatusCard?.ownerName ??
    user?.nickname ??
    user?.email.split('@')[0] ??
    '你';
  const ownerAvatarUrl = currentStatusCard?.ownerAvatarUrl ?? user?.avatar_url;

  const runPublishCeremony = async () => {
    if (process.env.JEST_WORKER_ID) return;
    setSealedBanner(true);
    await new Promise<void>((resolve) => {
      Animated.sequence([
        Animated.parallel([
          Animated.timing(flashOpacity, {
            toValue: 0.48,
            duration: 160,
            useNativeDriver: true,
          }),
          Animated.spring(tapeScale, {
            toValue: 1.15,
            friction: 5,
            useNativeDriver: true,
          }),
        ]),
        Animated.parallel([
          Animated.timing(flashOpacity, {
            toValue: 0,
            duration: 240,
            useNativeDriver: true,
          }),
          Animated.timing(tapeScale, {
            toValue: 1,
            duration: 240,
            useNativeDriver: true,
          }),
        ]),
        Animated.parallel([
          Animated.timing(cardTranslateY, {
            toValue: -28,
            duration: 360,
            useNativeDriver: true,
          }),
          Animated.timing(cardScale, {
            toValue: 0.94,
            duration: 360,
            useNativeDriver: true,
          }),
          Animated.timing(cardOpacity, {
            toValue: 0.14,
            duration: 360,
            useNativeDriver: true,
          }),
        ]),
      ]).start(() => resolve());
    });
  };

  return (
    <Screen
      scroll={false}
      bottomInset={false}
      silkBackdrop
      style={[styles.screen, { paddingBottom: Math.max(insets.bottom + 12, 18) }]}
    >
      <PageHeader
        title="预览状态"
        subtitle={
          isLocalPreview
            ? '本地预览，不会同步给 TA；配对后才能发布给对方'
            : '发布后会贴在对方桌角，并保存到共同回忆'
        }
      />

      <Animated.View
        style={[
          styles.card,
          {
            opacity: cardOpacity,
            transform: [
              { rotate: '-1.2deg' },
              { translateY: cardTranslateY },
              { scale: cardScale },
            ],
          },
        ]}
      >
        <Animated.View
          style={[styles.tape, { transform: [{ rotate: '4deg' }, { scale: tapeScale }] }]}
        />
        {displayHasPhoto ? (
          displayPhotoUri ? (
            <AdaptiveStatusPhoto
              accessibilityLabel="状态卡片预览照片"
              uri={displayPhotoUri}
              maxHeight={compact ? 200 : 280}
              borderRadius={18}
            />
          ) : (
            <SunsetScene tall={!compact} />
          )
        ) : (
          <View
            style={[
              styles.noPhoto,
              compact && styles.mediaCompact,
            ]}
          >
            <View style={[styles.noPhotoOrb, { backgroundColor: emotion.tint }]}>
              <EmotionIcon emotionKey={emotion.key} size={58} />
            </View>
            <Text style={styles.noPhotoText}>{emotion.label}</Text>
          </View>
        )}

        <View style={styles.cardCopy}>
          <View style={styles.emotionBadge}>
            <EmotionIcon emotionKey={emotion.key} size={17} />
            <Text style={styles.emotionBadgeText}>{emotion.label}</Text>
          </View>
          <Text style={styles.noteText}>{displayNote}</Text>
          <View style={styles.signature}>
            <UserAvatar
              avatarKey={currentStatusCard?.ownerAvatarKey ?? user?.avatar_key}
              avatarUrl={ownerAvatarUrl}
              size={24}
            />
            <Text style={styles.signatureText}>来自 {ownerName}</Text>
          </View>
        </View>

        <Animated.View
          pointerEvents="none"
          style={[styles.flashOverlay, { opacity: flashOpacity }]}
        />
      </Animated.View>

      {sealedBanner ? (
        <View style={styles.sealBanner}>
          <Ionicons name="sparkles" size={14} color={themeColors.amberAccentText} />
          <Text style={styles.sealBannerText}>
            {isLocalPreview ? '已保存到本地预览' : '已贴上今日桌角 · 同步给 TA'}
          </Text>
        </View>
      ) : null}

      {publishError ? (
        <View accessibilityRole="alert" style={styles.errorToast}>
          <Ionicons name="cloud-offline-outline" size={18} color={themeColors.danger} />
          <Text style={styles.errorToastText}>{publishError}</Text>
        </View>
      ) : null}

      <View style={styles.actions}>
        <SecondaryButton
          flex
          label="返回修改"
          icon="create-outline"
          disabled={publishing}
          onPress={() => router.back()}
        />
        <PrimaryButton
          flex
          label={
            publishing
              ? '正在贴上桌角…'
              : isLocalPreview
                ? '保存到本地预览'
                : '发布新状态'
          }
          icon="cloud-upload-outline"
          disabled={publishing}
          onPress={() => {
            setPublishError(null);
            setPublishing(true);
            setPublishedSnapshot({
              emotion,
              note: cardNote || '今天的心情，想让你知道',
              hasPhoto: statusPhotoSelected,
              photoUri: statusPhotoUri ?? currentStatusCard?.photoUrl ?? null,
            });
            void publishStatusCard()
              .then(async () => {
                await runPublishCeremony();
                if (typeof router.dismissAll === 'function') {
                  router.dismissAll();
                }
                router.replace('/');
              })
              .catch(() => {
                setPublishedSnapshot(null);
                setSealedBanner(false);
                setPublishError('状态卡片没有发布成功，请检查网络后重试');
              })
              .finally(() => setPublishing(false));
          }}
        />
      </View>

      <Text style={styles.footnote}>
        {isLocalPreview
          ? '本地预览只存在这台设备上，重启后消失\n登录并配对后才能同步给 TA'
          : '状态会在 48 小时后自动下线\n共同回忆中的副本仍会保留'}
      </Text>
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  screen: {
    gap: spacing.x3,
  },
  card: {
    flexShrink: 1,
    borderRadius: 26,
    backgroundColor: colors.diaryPaper,
    borderWidth: 1,
    borderColor: colors.diaryPaperEdge,
    padding: spacing.x3,
    gap: spacing.x3,
    overflow: 'visible',
    ...shadow,
  },
  noPhoto: {
    height: 224,
    borderRadius: 18,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
  },
  noPhotoOrb: {
    width: 82,
    height: 82,
    borderRadius: 41,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photo: {
    width: '100%',
    height: 224,
    borderRadius: 18,
  },
  mediaCompact: {
    height: 184,
  },
  noPhotoText: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 20,
    fontWeight: '700',
  },
  tape: {
    position: 'absolute',
    width: 74,
    height: 22,
    backgroundColor: 'rgba(221, 161, 94, 0.56)',
    borderRadius: 4,
    top: -10,
    alignSelf: 'center',
    zIndex: 2,
  },
  cardCopy: {
    paddingHorizontal: spacing.x2,
    paddingBottom: spacing.x1,
    gap: spacing.x2,
  },
  emotionBadge: {
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    backgroundColor: 'rgba(130, 108, 86, 0.14)',
    paddingHorizontal: spacing.x3,
    minHeight: 30,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x1,
  },
  emotionBadgeText: {
    color: colors.diaryInk,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '700',
  },
  noteText: {
    color: colors.diaryInk,
    fontFamily: fonts.display,
    fontSize: 20,
    lineHeight: 28,
    fontWeight: '600',
  },
  signature: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
  },
  signatureText: {
    color: colors.diaryInkSoft,
    fontFamily: fonts.body,
    ...typeScale.small,
  },
  flashOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 26,
    backgroundColor: colors.amberBright,
  },
  sealBanner: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.amberSoft,
    paddingHorizontal: spacing.x4,
    paddingVertical: 6,
  },
  sealBannerText: {
    color: colors.amberAccentText,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
  },
  errorToast: {
    borderRadius: radius.medium,
    backgroundColor: 'rgba(224, 122, 122, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(224, 122, 122, 0.35)',
    minHeight: 46,
    paddingHorizontal: spacing.x4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
  },
  errorToastText: {
    flex: 1,
    color: colors.danger,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '600',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x3,
  },
  footnote: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 17,
    textAlign: 'center',
  },
});
