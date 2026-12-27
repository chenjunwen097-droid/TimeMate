import { useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View, type ViewStyle } from 'react-native';

import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useGuardReview } from '../providers/GuardReviewProvider';
import { X } from 'lucide-react-native';
import { useThemeMode, useThemeTokens } from '../theme';
import { PortraitImage } from './PortraitImage';
import { detailTheme } from '../theme/detailTheme';
import { IconButton, PrimaryButton, SecondaryButton } from './Buttons';

const MAMAI_AVATAR = require('../../assets/images/mamai-avatar.png');

// Reanimated 3.17's Animated.View JSX types recurse infinitely against
// RN 0.88 in this repo (same workaround as ComposerBase.tsx).
const AnimatedBannerView = (Animated as unknown as {
  createAnimatedComponent: (component: unknown) => unknown;
}).createAnimatedComponent(View) as ComponentType<{
  style?: unknown;
  children?: ReactNode;
}>;

/**
 * Global non-modal top conflict floating overlay (`spec.md` §2.4, ADR-0003).
 *
 * - Mounted above `<Stack>` via `ConflictOverlaySlot`.
 * - Outer wrapper uses `pointerEvents="box-none"` so bottom UI stays fully interactive.
 * - Opaque `tokens.overlayOpaqueBg` prevents underlying-text ghosting (`spec.md` §6.2).
 * - Swipe up, tap close, or tap `先不用` records evaluationId cooldown.
 * - Safety Events / `high_risk` are strictly filtered out inside `reduceConflictOverlay`.
 */
export function ConflictFloatingOverlay() {
  const tokens = useThemeTokens();
  const mode = useThemeMode();
  const light = mode === 'light';
  const material = detailTheme(mode);
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const {
    guardStatus,
    overlayState,
    dismissConflictOverlay,
    enterMediationFromOverlay,
  } = useGuardReview();

  const prompt = guardStatus === 'active' ? overlayState.activePrompt : null;
  const translateY = useSharedValue(-160);
  const [joining, setJoining] = useState(false);
  const [failedId, setFailedId] = useState<string | null>(null);

  useEffect(() => {
    translateY.value = withSpring(prompt ? 0 : -160, {
      damping: 20,
      stiffness: 220,
    });
  }, [prompt, translateY]);

  const panGesture = Gesture.Pan()
    .onUpdate((event) => {
      if (event.translationY < 0) {
        translateY.value = event.translationY;
      }
    })
    .onEnd((event) => {
      if (event.translationY < -36 || event.velocityY < -450) {
        translateY.value = withSpring(-160, { damping: 20, stiffness: 240 });
        runOnJS(dismissConflictOverlay)();
      } else {
        translateY.value = withSpring(0, { damping: 20, stiffness: 220 });
      }
    });

  const animatedStyle = useAnimatedStyle<ViewStyle>(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  if (!prompt) {
    return null;
  }

  const handleEnterMediation = async () => {
    if (joining) return;
    const evalId = prompt.evaluationId;
    setFailedId(null);
    setJoining(true);
    const confirmed = await enterMediationFromOverlay();
    setJoining(false);
    if (!confirmed) {
      setFailedId(evalId);
      return;
    }
    router.push(`/mediation?mode=bilateral&evalId=${encodeURIComponent(evalId)}` as never);
  };

  return (
    <View
      pointerEvents="box-none"
      style={[styles.host, { top: insets.top + 8 }]}
    >
      <GestureDetector gesture={panGesture}>
        <AnimatedBannerView style={[animatedStyle, styles.readingColumn]}>
          <View style={material.paperShadow}>
            <View
              style={[
                styles.banner,
                {
                  backgroundColor: tokens.overlayOpaqueBg,
                  borderColor: tokens.cardRimHighlight,
                },
                styles.panel,
              ]}
            >
              <LinearGradient
                pointerEvents="none"
                colors={material.warm}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0.4 }}
                style={styles.tint}
              />
              <View style={styles.headerRow}>
                <PortraitImage amber={!light} source={MAMAI_AVATAR} style={styles.avatar} resizeMode="contain" />
                <Text style={[styles.headline, { color: tokens.textPrimary }, material.sectionTitle]}>
                  {prompt.headline}
                </Text>
                <IconButton
                  icon={X}
                  label="收起冲突提醒"
                  size={light ? 44 : 30}
                  onPress={dismissConflictOverlay}
                />
              </View>
              <ScrollView style={{ maxHeight: height * 0.2, flexGrow: 0 }}>
                <Text style={material.description}>{prompt.summary}</Text>
              </ScrollView>
              {failedId === prompt.evaluationId && (
                <Text accessibilityRole="alert" style={{ color: tokens.danger }}>
                  未能确认加入。请重试或让 TA 重新邀请。
                </Text>
              )}
              <View style={[styles.actionsRow, styles.wrapActions]}>
                <SecondaryButton
                  compact
                  height={44}
                  label="先不用"
                  onPress={dismissConflictOverlay}
                />
                <PrimaryButton
                  compact
                  height={44}
                  label={joining ? '确认中…' : prompt.partnerInvited ? '同意并加入' : prompt.primaryCta}
                  disabled={joining}
                  onPress={handleEnterMediation}
                />
              </View>
            </View>
          </View>
        </AnimatedBannerView>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    left: 14,
    right: 14,
    zIndex: 900,
  },
  readingColumn: { alignSelf: 'center', width: '100%', maxWidth: 600 },
  panel: { borderRadius: 24, paddingTop: 10, paddingBottom: 16 },
  tint: { ...StyleSheet.absoluteFill, borderRadius: 23 },
  avatar: { width: 34, height: 34 },
  wrapActions: { flexWrap: 'wrap', marginTop: 6 },
  banner: {
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 8,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headline: { fontSize: 15, fontWeight: '700', flex: 1 },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 2,
  },
});
