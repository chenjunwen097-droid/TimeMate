import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  PageHeader,
  Screen,
  SecondaryButton,
} from '@/components/AppChrome';
import { BreathingFeatheredAsset } from '@/components/ui/BreathingFeatheredAsset';
import { CtaTopHighlight } from '@/components/ui/CtaTopHighlight';
import { GlassCard } from '@/components/ui/GlassCard';
import { useVoicePlayback } from '@/messages/useVoicePlayback';
import { usePrototype } from '@/prototype/PrototypeContext';
import { fonts, radius, spacing, type ThemeColors } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';
import type { TimeMateTheme } from '@/theme/themeTokens';

const ARTIFACT_CAPSULE_LIGHT = require('../../../assets/home/artifact-capsule-light.png');
const ARTIFACT_CAPSULE_DARK = require('../../../assets/home/artifact-capsule-dark.png');

export default function CapsuleResultScreen() {
  const { colors: themeColors, isDark, theme } = useTheme();
  const styles = useMemo(() => createStyles(themeColors, theme), [themeColors, theme]);
  const {
    capsuleResult,
    capsuleSent,
    capsuleVoiceDurationMs,
    capsuleVoiceReady,
    capsuleVoiceAudio,
    sendCapsule,
  } = usePrototype();
  const insets = useSafeAreaInsets();
  const { player, status: audioStatus } = useVoicePlayback();
  const [loadedUri, setLoadedUri] = useState<string | null>(null);
  const [previewOpened, setPreviewOpened] = useState(false);
  const [sending, setSending] = useState(false);
  const [sealedToast, setSealedToast] = useState(false);
  const [sentSnapshot, setSentSnapshot] = useState<{
    text: string;
    voiceSeconds: number;
  } | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);

  const [stageTranslateY] = useState(() => new Animated.Value(0));
  const [stageScale] = useState(() => new Animated.Value(1));
  const [stageOpacity] = useState(() => new Animated.Value(1));

  const canSend =
    capsuleVoiceReady &&
    capsuleVoiceDurationMs !== null &&
    capsuleVoiceDurationMs > 0 &&
    capsuleResult.trim().length > 0;
  const sendEnabled = canSend && !sending && !capsuleSent;
  const voiceSeconds =
    sentSnapshot?.voiceSeconds ??
    Math.max(1, Math.round((capsuleVoiceDurationMs ?? 1000) / 1000));
  const previewText = sentSnapshot?.text ?? capsuleResult.trim();
  const showVoiceTag =
    Boolean(sentSnapshot) || Boolean(capsuleVoiceReady && capsuleVoiceDurationMs);

  const togglePlayAudio = () => {
    const uri = capsuleVoiceAudio?.uri;
    if (!uri) return;
    if (audioStatus.playing && loadedUri === uri) {
      player.pause();
      return;
    }
    if (loadedUri !== uri || audioStatus.didJustFinish) {
      player.replace(uri);
      setLoadedUri(uri);
    }
    player.play();
  };

  const runSendAnimation = async () => {
    if (process.env.JEST_WORKER_ID) return;
    setSealedToast(true);
    await new Promise<void>((resolve) => {
      Animated.sequence([
        Animated.timing(stageScale, {
          toValue: 0.94,
          duration: 180,
          useNativeDriver: true,
        }),
        Animated.delay(140),
        Animated.parallel([
          Animated.timing(stageTranslateY, {
            toValue: -44,
            duration: 420,
            useNativeDriver: true,
          }),
          Animated.timing(stageScale, {
            toValue: 0.86,
            duration: 420,
            useNativeDriver: true,
          }),
          Animated.timing(stageOpacity, {
            toValue: 0.08,
            duration: 420,
            useNativeDriver: true,
          }),
        ]),
      ]).start(() => resolve());
    });
  };

  const submit = async () => {
    if (sending || !canSend) return;
    player.pause();
    const snapshot = { text: capsuleResult.trim(), voiceSeconds };
    setSendError(null);
    setSending(true);
    try {
      setSentSnapshot(snapshot);
      await sendCapsule();
      await runSendAnimation();
      if (typeof router.dismissAll === 'function') {
        router.dismissAll();
      }
      // 回流到胶囊管理页：新寄出的胶囊在「我寄出的」里出现。
      router.replace('/emotion/capsule');
    } catch {
      setSentSnapshot(null);
      setSealedToast(false);
      setSendError('胶囊没有发送成功，请检查网络后再试一次。');
    } finally {
      setSending(false);
    }
  };

  return (
    <Screen
      scroll={false}
      bottomInset={false}
      silkBackdrop
      style={[styles.screen, { paddingBottom: Math.max(insets.bottom + 12, 18) }]}
    >
      <PageHeader
        title="情感胶囊预览"
        subtitle={'送出前可先试拆封确认\n发出后默认封缄保密'}
      />

      <Animated.View
        style={[
          styles.stage,
          {
            opacity: stageOpacity,
            transform: [{ translateY: stageTranslateY }, { scale: stageScale }],
          },
        ]}
      >
        {!previewOpened ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="试拆封情感胶囊"
            onPress={() => setPreviewOpened(true)}
            style={({ pressed }) => [pressed && styles.pressed]}
          >
            <GlassCard variant="primary" level={3} style={styles.sealedBox}>
              {/* v4 fixup2：封存胶囊与首页同款发光资产（透明底 normal），160dp。 */}
              <BreathingFeatheredAsset
                accessibilityLabel="封存的情感胶囊"
                source={isDark ? ARTIFACT_CAPSULE_DARK : ARTIFACT_CAPSULE_LIGHT}
                size={160}
                resizeMode="contain"
                blendMode="normal"
                glowColor="#FFC270"
                glowOpacity={0.4}
                breathing
              />
              {showVoiceTag ? (
                <Text style={styles.sealedDesc}>{`${voiceSeconds}″ 真实语音`}</Text>
              ) : null}
              <Text style={styles.sealedDesc}>轻点试拆封</Text>
              <Text style={styles.sealedTitle}>TA 收到的就是这枚封存胶囊</Text>
              <Text style={styles.sealedDesc}>
                {'对话界面不露出正文\n保留亲手开启的仪式感'}
              </Text>
            </GlassCard>
          </Pressable>
        ) : (
          <GlassCard variant="secondary" level={2} style={styles.previewCard}>
            <View style={styles.previewHeader}>
              <View style={styles.badge}>
                <Ionicons name="sparkles" size={13} color={theme.text.accent} />
                <Text style={styles.badgeText}>情感胶囊</Text>
              </View>
              {showVoiceTag ? (
                <View style={styles.voiceTag}>
                  <Ionicons name="mic-outline" size={13} color={theme.text.secondary} />
                  <Text style={styles.voiceTagText}>源自 {voiceSeconds}″ 真实语音</Text>
                </View>
              ) : null}
            </View>

            {capsuleVoiceAudio?.uri ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  audioStatus.playing && loadedUri === capsuleVoiceAudio.uri
                    ? '暂停胶囊语音'
                    : '播放胶囊语音'
                }
                onPress={togglePlayAudio}
                style={({ pressed }) => [styles.audioBar, pressed && styles.pressed]}
              >
                <View style={styles.audioPlayCircle}>
                  <Ionicons
                    name={
                      audioStatus.playing && loadedUri === capsuleVoiceAudio.uri
                        ? 'pause'
                        : 'play'
                    }
                    size={16}
                    color={theme.text.onCta}
                  />
                </View>
                <View style={styles.audioCopy}>
                  <Text style={styles.audioTitle}>
                    {audioStatus.playing && loadedUri === capsuleVoiceAudio.uri
                      ? '正在播放你的原声'
                      : '点击收听封存的原声'}
                  </Text>
                  <Text style={styles.audioMeta}>{voiceSeconds}″ 情感录音</Text>
                </View>
              </Pressable>
            ) : null}

            <Text accessibilityLabel="情感胶囊结果" style={styles.resultText}>
              {previewText || '暂无胶囊内容'}
            </Text>

            <Pressable
              accessibilityRole="button"
              onPress={() => {
                player.pause();
                setPreviewOpened(false);
              }}
              style={styles.resealLink}
            >
              <Ionicons name="lock-closed-outline" size={13} color={theme.text.secondary} />
              <Text style={styles.resealText}>重新合上封蜡</Text>
            </Pressable>
          </GlassCard>
        )}
      </Animated.View>

      {sealedToast ? (
        <View style={styles.sealedToast}>
          <Ionicons name="paper-plane" size={14} color={theme.text.accent} />
          <Text style={styles.sealedToastText}>封蜡落印 · 正在飞往你们的对话</Text>
        </View>
      ) : null}

      <Text style={styles.hint}>如需修改文字或重录语音，请返回上一步</Text>

      {!canSend && !sentSnapshot ? (
        <Text accessibilityRole="alert" style={styles.error}>
          请返回录制语音并确认文字后再发送
        </Text>
      ) : null}
      {sendError ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {sendError}
        </Text>
      ) : null}

      <View style={styles.actions}>
        <SecondaryButton
          flex
          label="返回修改"
          icon="arrow-back-outline"
          disabled={sending}
          onPress={() => {
            player.pause();
            router.back();
          }}
        />
        <Pressable
          accessibilityRole="button"
          disabled={!sendEnabled}
          onPress={() => void submit()}
          style={({ pressed }) => [
            styles.sendCta,
            {
              backgroundColor: sendEnabled ? 'transparent' : theme.accent.ctaDisabledBg,
            },
            sendEnabled && theme.shadow.ctaBloom,
            pressed && sendEnabled && styles.sendCtaPressed,
          ]}
        >
          {sendEnabled ? (
            <LinearGradient
              colors={theme.accent.cta}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={StyleSheet.absoluteFill}
            />
          ) : null}
          {sendEnabled ? <CtaTopHighlight /> : null}
          <Ionicons
            name="paper-plane-outline"
            size={18}
            color={sendEnabled ? theme.text.onCta : theme.accent.ctaDisabledText}
          />
          <Text
            style={[
              styles.sendCtaText,
              { color: sendEnabled ? theme.text.onCta : theme.accent.ctaDisabledText },
            ]}
          >
            {capsuleSent ? '已发送' : sending ? '正在封缄送出…' : '发送给 TA'}
          </Text>
        </Pressable>
      </View>
    </Screen>
  );
}

const createStyles = (colors: ThemeColors, theme: TimeMateTheme) =>
  StyleSheet.create({
    screen: {
      gap: spacing.x3,
      justifyContent: 'space-between',
    },
    stage: {
      flex: 1,
      justifyContent: 'center',
    },
    sealedBox: {
      paddingVertical: spacing.x6,
      paddingHorizontal: spacing.x5,
      alignItems: 'center',
      gap: spacing.x3,
    },
    sealedTitle: {
      color: theme.text.primary,
      fontFamily: fonts.display,
      fontSize: 17,
      fontWeight: '700',
      textAlign: 'center',
    },
    sealedDesc: {
      color: theme.text.secondary,
      fontFamily: fonts.body,
      fontSize: 12,
      lineHeight: 19,
      textAlign: 'center',
    },
    previewCard: {
      padding: spacing.x5,
      gap: spacing.x3,
    },
    previewHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    badge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      borderRadius: radius.pill,
      backgroundColor: colors.amberSoft,
      paddingHorizontal: spacing.x3,
      minHeight: 28,
    },
    badgeText: {
      color: theme.text.accent,
      fontFamily: fonts.body,
      fontSize: 11,
      fontWeight: '700',
    },
    voiceTag: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    voiceTagText: {
      color: theme.text.secondary,
      fontFamily: fonts.body,
      fontSize: 11,
    },
    audioBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.x3,
      borderRadius: radius.medium,
      backgroundColor: theme.surface.nested,
      borderWidth: 1,
      borderColor: theme.border.subtle,
      padding: spacing.x3,
    },
    audioPlayCircle: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: theme.accent.cta[1],
      alignItems: 'center',
      justifyContent: 'center',
    },
    audioCopy: {
      flex: 1,
      gap: 2,
    },
    audioTitle: {
      color: theme.text.primary,
      fontFamily: fonts.body,
      fontSize: 13,
      fontWeight: '600',
    },
    audioMeta: {
      color: theme.text.secondary,
      fontFamily: fonts.body,
      fontSize: 11,
    },
    resultText: {
      color: theme.text.primary,
      fontFamily: fonts.body,
      fontSize: 16,
      lineHeight: 26,
    },
    resealLink: {
      alignSelf: 'flex-end',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingTop: spacing.x1,
    },
    resealText: {
      color: theme.text.secondary,
      fontFamily: fonts.body,
      fontSize: 11,
    },
    sealedToast: {
      alignSelf: 'center',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      borderRadius: radius.pill,
      backgroundColor: colors.amberSoft,
      paddingHorizontal: spacing.x4,
      paddingVertical: 6,
    },
    sealedToastText: {
      color: theme.text.accent,
      fontFamily: fonts.body,
      fontSize: 12,
      fontWeight: '700',
    },
    hint: {
      color: theme.text.secondary,
      fontFamily: fonts.body,
      fontSize: 11,
      lineHeight: 17,
      textAlign: 'center',
    },
    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.x3,
    },
    sendCta: {
      flex: 1,
      minHeight: 50,
      borderRadius: radius.pill,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.x2,
      overflow: 'hidden',
    },
    sendCtaText: {
      fontFamily: fonts.body,
      fontSize: 15,
      lineHeight: 22,
      fontWeight: '700',
    },
    sendCtaPressed: {
      opacity: 0.9,
      transform: [{ scale: 0.985 }],
    },
    error: {
      color: colors.danger,
      fontFamily: fonts.body,
      fontSize: 11,
      lineHeight: 17,
      textAlign: 'center',
    },
    pressed: {
      opacity: 0.8,
      transform: [{ scale: 0.99 }],
    },
  });
