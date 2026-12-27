import { useEffect, useRef, useState } from 'react';
import { Animated, Image, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { useRouter } from 'expo-router';
import {
  getProfileAvatarLetter,
  getProfileDisplayName,
  shouldShowGuestDisclaimer,
} from '../../src/auth/authValidation';
import { ChevronLeft, CloudUpload, PenLine } from 'lucide-react-native';
import {
  IconButton,
  LocalDemoBanner,
  PrimaryButton,
  Screen,
  SecondaryButton,
} from '../../src/components';
import {
  StatusCardAuthorAvatar,
  StatusCardEmotionIcon,
} from '../../src/components/StatusCardVisuals';
import { useAuth, useStatusCards, type StatusCardDraft } from '../../src/providers';
import { EMOTION_LABELS, EMOTION_TINTS } from '../../src/state/statusCard';
import { useThemeMode, useThemeTokens } from '../../src/theme';
import { getHomeMood } from '../../src/theme/homeArtifact';
import { pearl } from '../../src/theme/pearl';

export default function StatusCardPreviewScreen() {
  const mode = useThemeMode();
  const isDark = mode === 'dark';
  const { width, fontScale } = useWindowDimensions();
  const tokens = useThemeTokens();
  const router = useRouter();
  const { user, tier } = useAuth();
  const { draft, setDraft, publishCard } = useStatusCards();

  const [archivedDraft, setArchivedDraft] = useState<StatusCardDraft | null>(null);
  const [isArchiving, setIsArchiving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);

  const cardScale = useRef(new Animated.Value(1)).current;
  const cardTranslateY = useRef(new Animated.Value(0)).current;
  const cardOpacity = useRef(new Animated.Value(1)).current;
  const tapeScale = useRef(new Animated.Value(1)).current;
  const flashOpacity = useRef(new Animated.Value(0)).current;
  const ceremonyRef = useRef<Animated.CompositeAnimation | null>(null);

  const activeDraft = archivedDraft ?? draft;
  const isGuest = shouldShowGuestDisclaimer(tier);

  useEffect(() => {
    if (!activeDraft && !isArchiving) {
      router.replace('/emotion/card' as never);
    }
  }, [activeDraft, isArchiving, router]);

  useEffect(() => {
    return () => {
      ceremonyRef.current?.stop();
    };
  }, []);

  if (!activeDraft) {
    return null;
  }

  const emotionTint = EMOTION_TINTS[activeDraft.emotion];
  const authorLabel = isGuest ? '我' : getProfileDisplayName(user);
  const authorGlyph = isGuest ? '☺' : getProfileAvatarLetter(user);

  const mood = getHomeMood(activeDraft.emotion);
  const tapeBg = isDark ? 'rgba(244,196,130,0.34)' : 'rgba(249,204,138,0.65)';
  const pillTagBg = isDark ? 'rgba(255,244,224,0.10)' : mood.bg;
  const primaryInk = isDark ? '#FFF9EE' : tokens.textPrimary;
  const mutedInk = isDark ? 'rgba(228,212,199,0.72)' : tokens.textSecondary;

  // AUDIT-15 (#75): old runPublishCeremony — flash + tape spring, then the
  // card lifts and fades. Parameters match the old version (767a360).
  const runPublishCeremony = (onDone: () => void) => {
    setSavedBanner(true);
    const ceremony = Animated.sequence([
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
    ]);
    ceremonyRef.current = ceremony;
    ceremony.start(({ finished }) => {
      if (finished) {
        onDone();
      }
    });
  };

  const handlePublish = async () => {
    if (isArchiving) return;
    setIsArchiving(true);
    setPublishError(null);
    setArchivedDraft(activeDraft);
    const outcome = await publishCard(activeDraft);
    if (outcome.status === 'failed' || outcome.status === 'support') {
      setArchivedDraft(null);
      setIsArchiving(false);
      setPublishError(outcome.message);
      return;
    }
    runPublishCeremony(() => {
      setDraft(null);
      router.replace('/(tabs)' as never);
    });
  };

  const isLivePaired = Boolean(
    tier === 'paired' && process.env.EXPO_PUBLIC_API_BASE_URL?.trim(),
  );
  // The local-only action has a longer label than the paired publish action.
  const stackActions = !isDark && (fontScale > 1.25 || width < (isLivePaired ? 335 : 380));
  const publishLabel = isArchiving
    ? isLivePaired
      ? '正在保存...'
      : '正在保存到本机...'
    : isLivePaired
      ? '发布状态'
      : '保存到本机演示';

  return (
    <Screen safeAreaBottom>
      <ScrollView contentContainerStyle={[styles.container, !isDark && styles.lightScroll]}>
        {/* Header Bar */}
        <View style={styles.header}>
          <IconButton
            icon={ChevronLeft}
            label="返回"
            onPress={() => router.back()}
            disabled={isArchiving}
            style={isDark ? styles.darkBack : pearl.back}
          />
          <View style={styles.headerCenter}>
            <Text style={[styles.headerTitle, { color: primaryInk }]}>预览状态</Text>
          </View>
          <View style={styles.headerSpacer} />
        </View>

        <LocalDemoBanner subject="状态卡" />

        {/* Animated Taped Polaroid Card */}
        <View style={styles.polaroidStage}>
          <Animated.View
            style={[
              styles.polaroidAnimatedWrap,
              {
                opacity: cardOpacity,
                transform: [
                  { translateY: cardTranslateY },
                  { scale: cardScale },
                  { rotate: '-1.4deg' },
                ],
              },
            ]}
          >
            <Animated.View
              pointerEvents="none"
              style={[
                styles.tape,
                {
                  backgroundColor: tapeBg,
                  transform: [{ rotate: '2deg' }, { scale: tapeScale }],
                },
              ]}
            />
            <View
              style={[
                styles.polaroidShadow,
                isDark ? { shadowColor: tokens.shadowColor } : pearl.paperShadow,
              ]}
            >
              <View
                style={[
                  styles.polaroidCard,
                  isDark ? styles.darkPaper : pearl.paper,
                ]}
              >
                {/* Photo / Mood Showcase Area */}
                <View style={[styles.photoSlot, !isDark && pearl.photo, { backgroundColor: isDark ? '#382A1E' : mood.bg }]}>
                  {activeDraft.photoUrl ? (
                    <Image
                      source={{ uri: activeDraft.photoUrl }}
                      style={styles.photoPreview}
                    />
                  ) : (
                    <View style={styles.moodShowcase}>
                      <View
                        style={[
                          styles.moodHalo,
                          isDark ? { backgroundColor: emotionTint.darkBg } : pearl.halo,
                        ]}
                      >
                        <StatusCardEmotionIcon
                          key={activeDraft.emotion}
                          emotion={activeDraft.emotion}
                          size={isDark ? 44 : 78}
                          accessibilityLabel={`${EMOTION_LABELS[activeDraft.emotion]}情绪插画`}
                        />
                      </View>
                      <Text style={[styles.moodTitle, { color: primaryInk }]}>
                        {EMOTION_LABELS[activeDraft.emotion]}
                      </Text>
                    </View>
                  )}
                </View>

                {/* Emotion Pill Tag */}
                <View style={[styles.emotionTagPill, { backgroundColor: pillTagBg }]}>
                  <StatusCardEmotionIcon
                    key={activeDraft.emotion}
                    emotion={activeDraft.emotion}
                    size={18}
                    accessibilityLabel={`${EMOTION_LABELS[activeDraft.emotion]}情绪插画`}
                  />
                  <Text style={[styles.emotionTagLabel, { color: isDark ? primaryInk : mood.fg }]}>
                    {EMOTION_LABELS[activeDraft.emotion]}
                  </Text>
                </View>

                {/* Note Text */}
                <Text style={[styles.noteText, { color: primaryInk }]}>
                  {activeDraft.note}
                </Text>

                {/* Bottom Signature Row */}
                <View style={[styles.authorRow, !isDark && pearl.signature]}>
                  <StatusCardAuthorAvatar
                    avatarUrl={isGuest ? null : user?.avatarUrl}
                    fallbackGlyph={authorGlyph}
                    size={24}
                    backgroundColor={isDark ? '#F3D39C' : '#261C14'}
                    foregroundColor={isDark ? '#261C14' : '#F3D39C'}
                    accessibilityLabel={`${authorLabel}的头像`}
                  />
                  <Text style={[styles.authorText, !isDark && styles.lightAuthor, { color: mutedInk }]}>
                    来自 {authorLabel}
                  </Text>
                </View>

                {/* Publish-ceremony flash overlay (AUDIT-15) */}
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.flashOverlay,
                    {
                      backgroundColor: tokens.glowWarmColor,
                      opacity: flashOpacity,
                    },
                  ]}
                />
              </View>
            </View>
          </Animated.View>

          {savedBanner ? (
            <View
              pointerEvents="none"
              style={[
                styles.archiveToast,
                {
                  backgroundColor: isDark ? '#2B2017' : '#FFF8EE',
                  borderColor: tokens.textAccent,
                },
              ]}
            >
              <Text style={[styles.archiveToastText, { color: primaryInk }]}>
                {isLivePaired ? '状态已同步 · 48 小时后自动下线' : '已保存到本机演示 · 不会同步给 TA'}
              </Text>
            </View>
          ) : null}
        </View>

        {publishError ? (
          <Text accessibilityRole="alert" style={[styles.footerDisclaimer, { color: mutedInk }]}>
            {publishError}
          </Text>
        ) : null}

        <View style={[styles.actionsRow, stackActions && styles.stacked]}>
          <SecondaryButton
            flex={!stackActions}
            label="返回修改"
            icon={PenLine}
            onPress={() => router.back()}
            disabled={isArchiving}
          />

          <PrimaryButton
            label={publishLabel}
            icon={CloudUpload}
            onPress={handlePublish}
            disabled={isArchiving}
            style={!stackActions && styles.primaryFlex}
          />
        </View>

        {/* Guest-only Footer Disclaimer (`spec.md` §2.3.5) */}
        {isGuest ? (
          <Text style={[styles.footerDisclaimer, { color: mutedInk }]}>
            访客本机演示只存在这台设备上，重启后消失{'\n'}不会同步给 TA，登录后也不会迁移
          </Text>
        ) : isLivePaired ? (
          <Text style={[styles.footerDisclaimer, { color: mutedInk }]}>
            发布后会在首页停留 48 小时，之后自动下线
          </Text>
        ) : (
          <Text style={[styles.footerDisclaimer, { color: mutedInk }]}>
            本机演示：保存后只在这台设备首页停留 48 小时，不会同步给 TA
          </Text>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  darkBack: { backgroundColor: 'rgba(46,34,24,0.88)', borderColor: 'rgba(243,211,156,0.16)', borderRadius: 12 },
  darkPaper: { backgroundColor: '#2B2017', borderColor: 'rgba(243,211,156,0.18)' },
  lightScroll: { width: '100%', maxWidth: 636, alignSelf: 'center' },
  container: {
    flexGrow: 1,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 24,
    gap: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  headerTitle: {
    fontSize: 19,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  headerSpacer: {
    width: 38,
    height: 38,
  },
  polaroidStage: {
    paddingTop: 12,
    alignItems: 'stretch',
    justifyContent: 'center',
  },
  polaroidAnimatedWrap: {
    alignItems: 'stretch',
  },
  tape: {
    position: 'absolute',
    top: -10,
    alignSelf: 'center',
    width: 82,
    height: 22,
    borderRadius: 3,
    zIndex: 10,
  },
  polaroidShadow: {
    shadowOpacity: 0.14,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
  polaroidCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 14,
    paddingBottom: 18,
    gap: 14,
  },
  photoSlot: {
    height: 224,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  photoPreview: {
    width: '100%',
    height: '100%',
  },
  moodShowcase: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  moodHalo: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moodTitle: {
    fontSize: 19,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  emotionTagPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  emotionTagLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  noteText: {
    fontSize: 18,
    lineHeight: 26,
    fontWeight: '600',
    paddingHorizontal: 2,
  },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 2,
    paddingTop: 2,
  },
  lightAuthor: { flexShrink: 1, minWidth: 0 },
  authorText: {
    fontSize: 13,
    fontWeight: '500',
  },
  flashOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 24,
  },
  archiveToast: {
    position: 'absolute',
    alignSelf: 'center',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 10,
    shadowOpacity: 0.14,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  archiveToastText: {
    fontSize: 14,
    fontWeight: '600',
  },
  primaryFlex: { flex: 1.2 },
  stacked: { flexDirection: 'column', alignItems: 'stretch' },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 4,
  },
  footerDisclaimer: {
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
    marginTop: 2,
  },
});
