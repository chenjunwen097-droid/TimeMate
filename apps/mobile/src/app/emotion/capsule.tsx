import { Ionicons } from '@expo/vector-icons';
import { RecordingPresets, useAudioRecorder } from 'expo-audio';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  type GestureResponderEvent,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useOptionalAuth } from '@/auth/AuthContext';
import { PageHeader, Screen, useSharedStyles } from '@/components/AppChrome';
import { CapsuleArtifact } from '@/components/Illustrations';
import { BreathingAmberAura } from '@/components/LivingAmberGlow';
import {
  composerBottomPadding,
  manualKeyboardPadding,
  useKeyboardMetrics,
} from '@/components/keyboardOverlap';
import { GlassCard } from '@/components/ui/GlassCard';
import { useVoicePlayback } from '@/messages/useVoicePlayback';
import { createExpoVoiceRecorder } from '@/privateVent/recorder';
import { usePrototype } from '@/prototype/PrototypeContext';
import { createSpeechToTextTransport } from '@/speechToText/transport';
import { fonts, radius, spacing, type ThemeColors } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';
import type { TimeMateTheme } from '@/theme/themeTokens';

const RECORD_HOLD_MS = 60;

export function resolveCapsuleVoiceCancel(dy: number): boolean {
  return dy <= -45;
}

function gesturePageY(event: GestureResponderEvent): number | null {
  const { pageY, touches } = event.nativeEvent;
  if (typeof pageY === 'number') return pageY;
  const touchY = touches?.[0]?.pageY;
  return typeof touchY === 'number' ? touchY : null;
}

export default function CapsuleScreen() {
  const { colors: themeColors, theme } = useTheme();
  const dynamicShared = useSharedStyles();
  const styles = useMemo(() => createStyles(themeColors, theme), [themeColors, theme]);
  const insets = useSafeAreaInsets();
  const keyboardMetrics = useKeyboardMetrics();
  const {
    capsuleInput,
    setCapsuleInput,
    capsuleVoiceReady,
    capsuleVoiceDurationMs,
    capsuleVoiceAudio,
    setCapsuleVoiceTranscript,
    setCapsuleResult,
  } = usePrototype();
  const auth = useOptionalAuth();
  const audioRecorder = useAudioRecorder({
    ...RecordingPresets.HIGH_QUALITY,
    isMeteringEnabled: true,
  });
  const recorder = useMemo(
    () => createExpoVoiceRecorder(audioRecorder),
    [audioRecorder],
  );
  const { player: voicePlayer, status: voiceStatus } = useVoicePlayback();
  const [loadedPreviewUri, setLoadedPreviewUri] = useState<string | null>(null);
  const [voiceStage, setVoiceStage] = useState<'idle' | 'recording' | 'transcribing'>('idle');
  const [voiceArmed, setVoiceArmed] = useState(false);
  const [cancelZone, setCancelZone] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordingMetering, setRecordingMetering] = useState(-45);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const startedAtRef = useRef<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recordingRef = useRef(false);
  const cancelZoneRef = useRef(false);
  const startYRef = useRef(0);
  const lastDyRef = useRef(0);

  const clearRecordingTimers = useCallback(() => {
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    if (timerRef.current) clearInterval(timerRef.current);
    holdTimerRef.current = null;
    timerRef.current = null;
  }, []);

  useEffect(
    () => () => {
      clearRecordingTimers();
      recordingRef.current = false;
      void recorder.cancel().catch(() => undefined);
    },
    [clearRecordingTimers, recorder],
  );

  const startInlineRecording = useCallback(async (): Promise<boolean> => {
    if (!auth) {
      router.push({
        pathname: '/private-vent/voice',
        params: { target: 'capsule' },
      });
      return false;
    }
    Keyboard.dismiss();
    voicePlayer.pause();
    setVoiceError(null);
    const granted = await recorder.requestPermission();
    if (!granted) {
      setVoiceError('没有麦克风权限，请在系统设置中允许录音。');
      return false;
    }
    await recorder.start();
    recordingRef.current = true;
    startedAtRef.current = Date.now();
    setRecordingSeconds(0);
    setRecordingMetering(-45);
    setVoiceStage('recording');
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      if (!recordingRef.current || !startedAtRef.current) return;
      const status = recorder.getStatus?.();
      const elapsed = status?.duration_ms ?? Date.now() - startedAtRef.current;
      setRecordingSeconds(Math.max(0, Math.floor(elapsed / 1000)));
      if (typeof status?.metering === 'number') {
        setRecordingMetering(status.metering);
      }
    }, 200);
    return true;
  }, [auth, recorder, voicePlayer]);

  const finishRecording = useCallback(
    async (shouldCancel: boolean) => {
      if (!recordingRef.current) return;
      recordingRef.current = false;
      clearRecordingTimers();
      const elapsed = startedAtRef.current ? Date.now() - startedAtRef.current : 0;
      startedAtRef.current = null;
      setCancelZone(false);
      cancelZoneRef.current = false;
      setRecordingSeconds(0);
      setRecordingMetering(-45);

      if (shouldCancel) {
        await recorder.cancel().catch(() => undefined);
        setVoiceStage('idle');
        return;
      }

      if (!auth) {
        setVoiceStage('idle');
        return;
      }

      let audio;
      try {
        audio = await recorder.stop();
      } catch {
        setVoiceStage('idle');
        setVoiceError('结束录音时出现问题，请再录一次。');
        return;
      }

      const effectiveDurationMs = Math.max(audio.duration_ms, elapsed);
      if (effectiveDurationMs < 1000) {
        await recorder.discard(audio).catch(() => undefined);
        setVoiceStage('idle');
        setVoiceError('说话时间太短，请按住至少说满 1 秒。');
        return;
      }

      setVoiceStage('transcribing');
      setVoiceError(null);
      let kept = false;
      try {
        const transport = createSpeechToTextTransport(auth.request);
        const result = await transport.transcribe(
          { ...audio, duration_ms: effectiveDurationMs },
          () => undefined,
        );
        const transcript = result.transcript.trim();
        if (!transcript) {
          setVoiceError('没有识别到清晰的语音内容，请再试一次。');
        } else {
          kept = true;
          const prevUri = capsuleVoiceAudio?.uri;
          setLoadedPreviewUri(null);
          setCapsuleVoiceTranscript(transcript, effectiveDurationMs, {
            uri: audio.uri,
            contentType: audio.content_type,
            sizeBytes: audio.size_bytes,
            fileName: `capsule-${Date.now()}.m4a`,
          });
          if (prevUri && prevUri !== audio.uri) {
            void recorder
              .discard({
                uri: prevUri,
                content_type: audio.content_type,
                size_bytes: 0,
                duration_ms: 0,
              })
              .catch(() => undefined);
          }
        }
      } catch {
        setVoiceError('这段语音没有成功转成文字，请重试。');
      } finally {
        if (!kept) {
          await recorder.discard(audio).catch(() => undefined);
        }
        setVoiceStage('idle');
      }
    },
    [auth, capsuleVoiceAudio, clearRecordingTimers, recorder, setCapsuleVoiceTranscript],
  );

  const handleVoiceGrant = (event: GestureResponderEvent) => {
    if (voiceStage === 'transcribing') return;
    if (!auth) {
      router.push({
        pathname: '/private-vent/voice',
        params: { target: 'capsule' },
      });
      return;
    }
    startYRef.current = gesturePageY(event) ?? 0;
    lastDyRef.current = 0;
    setVoiceArmed(true);
    setCancelZone(false);
    cancelZoneRef.current = false;
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    holdTimerRef.current = setTimeout(async () => {
      holdTimerRef.current = null;
      const started = await startInlineRecording();
      if (started) {
        const nextCancel = resolveCapsuleVoiceCancel(lastDyRef.current);
        cancelZoneRef.current = nextCancel;
        setCancelZone(nextCancel);
      } else {
        setVoiceArmed(false);
      }
    }, RECORD_HOLD_MS);
  };

  const handleVoiceMove = (event: GestureResponderEvent) => {
    const pageY = gesturePageY(event);
    if (pageY === null) return;
    const dy = pageY - startYRef.current;
    lastDyRef.current = dy;
    if (!recordingRef.current) return;
    const nextCancel = resolveCapsuleVoiceCancel(dy);
    if (cancelZoneRef.current !== nextCancel) {
      cancelZoneRef.current = nextCancel;
      setCancelZone(nextCancel);
    }
  };

  const handleVoiceRelease = () => {
    const stillWaitingHold = holdTimerRef.current !== null;
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    holdTimerRef.current = null;
    setVoiceArmed(false);
    if (!recordingRef.current) {
      if (stillWaitingHold && auth) {
        setVoiceError('说话时间太短，请按住语音按钮说话。');
      }
      return;
    }
    void finishRecording(cancelZoneRef.current);
  };

  const handleVoiceTerminate = () => {
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    holdTimerRef.current = null;
    setVoiceArmed(false);
    void finishRecording(true);
  };

  const toggleVoicePreview = () => {
    if (!capsuleVoiceAudio?.uri) return;
    if (voiceStatus.playing && loadedPreviewUri === capsuleVoiceAudio.uri) {
      voicePlayer.pause();
      return;
    }
    if (loadedPreviewUri !== capsuleVoiceAudio.uri || voiceStatus.didJustFinish) {
      voicePlayer.replace(capsuleVoiceAudio.uri);
      setLoadedPreviewUri(capsuleVoiceAudio.uri);
    }
    voicePlayer.play();
  };

  const confirmedText = capsuleVoiceReady ? capsuleInput.trim() : '';
  const canGenerate =
    capsuleVoiceReady && confirmedText.length > 0 && voiceStage === 'idle';
  const durationSeconds = capsuleVoiceDurationMs
    ? Math.max(1, Math.round(capsuleVoiceDurationMs / 1000))
    : null;
  const normalizedLevel = Math.max(0.08, Math.min(1, (recordingMetering + 60) / 60));

  // 按住录音时的脉冲扩散波纹（ui.md §8）：手指导通期间循环扩散。
  const [holdRipple] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (process.env.JEST_WORKER_ID) return undefined;
    if (!(voiceArmed || voiceStage === 'recording')) return undefined;
    holdRipple.setValue(0);
    const loop = Animated.loop(
      Animated.timing(holdRipple, {
        toValue: 1,
        duration: 1200,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [voiceArmed, voiceStage, holdRipple]);

  return (
    <Screen scroll={false} padded={false} bottomInset={false} silkBackdrop>
      <KeyboardAvoidingView
        style={[
          styles.flex,
          {
            paddingBottom: manualKeyboardPadding(
              Platform.OS,
              keyboardMetrics.visible,
              keyboardMetrics.height,
            ),
          },
        ]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={[styles.flex, styles.bodyContent]}>
          <PageHeader
            title="情感胶囊"
            subtitle={'装进真实的语音与真心话\n由 TA 亲手拆封'}
          />

          {!keyboardMetrics.visible ? (
            <View style={styles.artifactStage}>
              <BreathingAmberAura
                size={230}
                color={theme.semantic.sealBg}
                midColor={theme.semantic.sealBg}
                minOpacity={0.5}
                maxOpacity={0.9}
                durationMs={3200}
                style={styles.artifactSealHalo}
              />
              <View style={styles.artifactDisc}>
                <LinearGradient
                  colors={theme.surface.l3Gradient}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                <CapsuleArtifact
                  compact
                  sealed={!capsuleVoiceReady}
                  opened={capsuleVoiceReady}
                  durationLabel={durationSeconds ? `${durationSeconds}″ 真实语音` : undefined}
                  hintText={capsuleVoiceReady ? '语音已封入' : '等待封入声音'}
                />
              </View>
            </View>
          ) : null}

          <GlassCard
            variant="secondary"
            level={1}
            style={[
              styles.voiceNotice,
              capsuleVoiceReady && styles.voiceNoticeReady,
              voiceStage === 'recording' && styles.voiceNoticeRecording,
            ]}
          >
            <View style={styles.voiceNoticeIcon}>
              {voiceStage === 'transcribing' ? (
                <ActivityIndicator size="small" color={theme.text.accent} />
              ) : (
                <Ionicons
                  name={voiceStage === 'recording' ? 'mic' : 'mic-outline'}
                  size={19}
                  color={voiceStage === 'recording' ? themeColors.danger : theme.text.accent}
                />
              )}
            </View>
            <View style={styles.voiceNoticeCopy}>
              <Text style={styles.voiceNoticeTitle}>
                {voiceStage === 'recording'
                  ? `正在录音 ${recordingSeconds} 秒`
                  : voiceStage === 'transcribing'
                    ? '正在整理声音与文字…'
                    : capsuleVoiceReady
                      ? '语音已转成文字'
                      : '先录一段语音给我'}
              </Text>
              <Text numberOfLines={2} style={styles.voiceNoticeBody}>
                {voiceStage === 'recording'
                  ? cancelZone
                    ? '松开手指即可取消本次录音'
                    : '松开底部语音按钮保存声音并转文字，上滑取消'
                  : voiceStage === 'transcribing'
                    ? '请稍候，正在整理原声与文字'
                    : capsuleVoiceReady
                      ? '可试听原声或微调文字\n对方拆封后即可同时听见与看见'
                      : '按住下方按钮录音\n录下的声音才能封进情感胶囊'}
              </Text>
            </View>
            {capsuleVoiceReady && capsuleVoiceAudio?.uri && voiceStage === 'idle' ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  voiceStatus.playing && loadedPreviewUri === capsuleVoiceAudio.uri
                    ? '暂停试听胶囊语音'
                    : '试听胶囊语音'
                }
                onPress={toggleVoicePreview}
                style={styles.playPill}
              >
                <Ionicons
                  name={
                    voiceStatus.playing && loadedPreviewUri === capsuleVoiceAudio.uri
                      ? 'pause'
                      : 'play'
                  }
                  size={15}
                  color={theme.text.onCta}
                />
              </Pressable>
            ) : null}
          </GlassCard>

          {voiceError ? (
            <Text accessibilityRole="alert" style={styles.voiceError}>
              {voiceError}
            </Text>
          ) : null}

          <TextInput
            accessibilityLabel="情感胶囊输入"
            editable={capsuleVoiceReady && voiceStage === 'idle'}
            multiline
            value={capsuleVoiceReady ? capsuleInput : ''}
            onChangeText={(next) => {
              if (!capsuleVoiceReady) return;
              setCapsuleInput(next);
            }}
            placeholder={
              capsuleVoiceReady
                ? '确认或微调想放进胶囊的话…'
                : '按住下方语音按钮录音并转写后，文字会出现在这里'
            }
            placeholderTextColor={themeColors.inkSoft}
            style={[
              dynamicShared.input,
              styles.input,
              !capsuleVoiceReady && styles.inputLocked,
            ]}
          />
        </View>

        {voiceStage === 'recording' || voiceArmed ? (
          <View accessibilityLabel="正在录音" style={styles.recordingOverlay}>
            <LinearGradient
              colors={
                cancelZone
                  ? ['rgba(224,122,122,0)', 'rgba(224,122,122,0.22)', 'rgba(163,66,85,0.92)']
                  : ['rgba(221,161,94,0)', 'rgba(221,161,94,0.22)', 'rgba(148,96,46,0.94)']
              }
              locations={[0, 0.5, 1]}
              style={StyleSheet.absoluteFill}
            />
            <View
              style={[
                styles.recordingBubble,
                cancelZone && styles.recordingBubbleCancel,
              ]}
            >
              <View style={styles.waveform}>
                {[0.5, 0.85, 0.65, 1, 0.72, 0.9, 0.58, 0.8, 0.62, 0.92].map(
                  (height, index) => (
                    <View
                      key={index}
                      style={[
                        styles.waveBar,
                        { height: 6 + 22 * height * normalizedLevel },
                      ]}
                    />
                  ),
                )}
              </View>
              <Text style={styles.recordingDuration}>{recordingSeconds}″</Text>
            </View>
            <Text style={styles.recordingHint}>
              {cancelZone ? '松开取消' : '松开保存原声并转文字，上移取消'}
            </Text>
          </View>
        ) : null}

        <View
          style={[
            styles.bottomDock,
            {
              paddingBottom: keyboardMetrics.visible
                ? spacing.x2
                : composerBottomPadding(insets.bottom),
            },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            disabled={!canGenerate}
            onPress={() => {
              if (!canGenerate) return;
              voicePlayer.pause();
              setCapsuleResult(confirmedText);
              router.push('/emotion/capsule-result');
            }}
            style={({ pressed }) => [
              styles.capsuleCta,
              {
                backgroundColor: canGenerate ? 'transparent' : theme.accent.ctaDisabledBg,
              },
              canGenerate && theme.shadow.ctaBloom,
              pressed && canGenerate && styles.capsuleCtaPressed,
            ]}
          >
            {canGenerate ? (
              <LinearGradient
                colors={theme.accent.cta}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={StyleSheet.absoluteFill}
              />
            ) : null}
            <Ionicons
              name="sparkles-outline"
              size={18}
              color={canGenerate ? theme.text.onCta : theme.accent.ctaDisabledText}
            />
            <Text
              style={[
                styles.capsuleCtaText,
                { color: canGenerate ? theme.text.onCta : theme.accent.ctaDisabledText },
              ]}
            >
              {canGenerate ? '整理成情感胶囊' : '先录制语音'}
            </Text>
          </Pressable>

          <View
            accessibilityLabel="语音输入情感胶囊"
            accessibilityRole="button"
            onStartShouldSetResponder={() => voiceStage !== 'transcribing'}
            onMoveShouldSetResponder={() => voiceStage !== 'transcribing'}
            onResponderTerminationRequest={() => false}
            onResponderGrant={handleVoiceGrant}
            onResponderMove={handleVoiceMove}
            onResponderRelease={handleVoiceRelease}
            onResponderTerminate={handleVoiceTerminate}
            style={[
              styles.voiceHoldBar,
              (voiceArmed || voiceStage === 'recording' || voiceStage === 'transcribing') &&
                styles.voiceHoldBarActive,
              cancelZone && styles.voiceHoldBarCancel,
            ]}
          >
            {(voiceArmed || voiceStage === 'recording') && !cancelZone ? (
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.voiceHoldRipple,
                  {
                    opacity: holdRipple.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.55, 0],
                    }),
                    transform: [
                      {
                        scale: holdRipple.interpolate({
                          inputRange: [0, 1],
                          outputRange: [1, 1.1],
                        }),
                      },
                    ],
                  },
                ]}
              />
            ) : null}
            {(voiceArmed || voiceStage === 'recording') && !cancelZone ? (
              <LinearGradient
                colors={theme.accent.cta}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={[StyleSheet.absoluteFill, { borderRadius: radius.medium }]}
              />
            ) : null}
            {voiceStage === 'transcribing' ? (
              <ActivityIndicator size="small" color={theme.accent.outlineBtnText} />
            ) : (
              <Ionicons
                name={cancelZone ? 'close-circle' : 'mic'}
                size={18}
                color={
                  voiceArmed || voiceStage === 'recording'
                    ? theme.text.onCta
                    : theme.accent.outlineBtnText
                }
              />
            )}
            <Text
              style={[
                styles.voiceHoldText,
                (voiceArmed ||
                  voiceStage === 'recording' ||
                  voiceStage === 'transcribing') &&
                  styles.voiceHoldTextActive,
              ]}
            >
              {voiceStage === 'transcribing'
                ? '正在识别…'
                : voiceStage === 'recording'
                  ? cancelZone
                    ? '松开 取消'
                    : '松开 确认'
                  : voiceArmed
                    ? '准备录音…'
                    : capsuleVoiceReady
                      ? '按住 重新录音'
                      : '按住 说话'}
            </Text>
          </View>

          <Text style={styles.disclaimer}>
            发送后界面默认隐藏正文，保留拆封惊喜
          </Text>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const createStyles = (colors: ThemeColors, theme: TimeMateTheme) =>
  StyleSheet.create({
  flex: {
    flex: 1,
  },
  bodyContent: {
    paddingHorizontal: spacing.x5,
    paddingTop: spacing.x3,
    paddingBottom: spacing.x3,
    gap: spacing.x3,
  },
  artifactStage: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 2,
    position: 'relative',
  },
  artifactSealHalo: {
    position: 'absolute',
    top: -11,
    left: '50%',
    marginLeft: -115,
  },
  artifactDisc: {
    width: 208,
    height: 208,
    borderRadius: 104,
    borderWidth: 1,
    borderColor: theme.border.specular[0],
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  voiceNotice: {
    padding: spacing.x3,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x3,
  },
  voiceNoticeReady: {
    borderColor: colors.amber,
    backgroundColor: colors.amberSoft,
  },
  voiceNoticeRecording: {
    borderColor: colors.danger,
    backgroundColor: 'rgba(224, 122, 122, 0.14)',
  },
  voiceError: {
    color: colors.danger,
    fontFamily: fonts.body,
    fontSize: 11,
    textAlign: 'center',
  },
  voiceNoticeIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: theme.surface.nested,
    alignItems: 'center',
    justifyContent: 'center',
  },
  voiceNoticeCopy: {
    flex: 1,
    gap: 2,
  },
  voiceNoticeTitle: {
    color: theme.text.primary,
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '700',
  },
  voiceNoticeBody: {
    color: theme.text.secondary,
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 16,
  },
  playPill: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: theme.accent.cta[1],
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    minHeight: 88,
    textAlignVertical: 'top',
    paddingTop: spacing.x3,
    backgroundColor: theme.surface.nested,
    borderColor: theme.border.subtle,
    borderRadius: 18,
  },
  inputLocked: {
    opacity: 0.65,
    backgroundColor: theme.surface.l1,
  },
  recordingOverlay: {
    paddingHorizontal: spacing.x5,
    paddingVertical: spacing.x4,
    alignItems: 'center',
    gap: spacing.x2,
    overflow: 'hidden',
  },
  recordingBubble: {
    minWidth: 220,
    minHeight: 54,
    borderRadius: 20,
    paddingHorizontal: spacing.x4,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.amber,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x3,
  },
  recordingBubbleCancel: {
    backgroundColor: colors.danger,
    borderColor: colors.danger,
  },
  waveform: {
    flex: 1,
    height: 30,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  waveBar: {
    width: 3,
    borderRadius: 2,
    backgroundColor: colors.amberBright,
  },
  recordingDuration: {
    minWidth: 32,
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'right',
  },
  recordingHint: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  bottomDock: {
    paddingHorizontal: spacing.x5,
    paddingTop: spacing.x3,
    gap: spacing.x2,
    backgroundColor: theme.surface.l1,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.border.subtle,
  },
  capsuleCta: {
    minHeight: 50,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
    overflow: 'hidden',
  },
  capsuleCtaText: {
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '700',
  },
  capsuleCtaPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.985 }],
  },
  voiceHoldBar: {
    minHeight: 48,
    borderRadius: radius.medium,
    backgroundColor: theme.accent.outlineBtnBg,
    borderWidth: 1,
    borderColor: theme.accent.outlineBtnBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
    position: 'relative',
    overflow: 'visible',
  },
  voiceHoldBarActive: {
    borderColor: theme.accent.cta[0],
    ...theme.shadow.ctaBloom,
  },
  voiceHoldRipple: {
    position: 'absolute',
    left: -6,
    right: -6,
    top: -6,
    bottom: -6,
    borderRadius: radius.medium + 6,
    borderWidth: 1.5,
    borderColor: theme.accent.cta[0],
  },
  voiceHoldBarCancel: {
    backgroundColor: colors.danger,
    borderColor: colors.danger,
  },
  voiceHoldText: {
    color: theme.accent.outlineBtnText,
    fontFamily: fonts.body,
    fontSize: 15,
    fontWeight: '700',
  },
  voiceHoldTextActive: {
    color: theme.text.onCta,
  },
  disclaimer: {
    color: theme.text.secondary,
    fontFamily: fonts.body,
    fontSize: 11,
    textAlign: 'center',
  },
});
