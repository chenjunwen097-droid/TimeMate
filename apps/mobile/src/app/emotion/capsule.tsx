import { Ionicons } from '@expo/vector-icons';
import { RecordingPresets, useAudioRecorder } from 'expo-audio';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  type GestureResponderEvent,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useOptionalAuth } from '@/auth/AuthContext';
import { PageHeader, PrimaryButton, Screen, sharedStyles } from '@/components/AppChrome';
import {
  composerBottomPadding,
  manualKeyboardPadding,
  useKeyboardMetrics,
} from '@/components/keyboardOverlap';
import { createExpoVoiceRecorder } from '@/privateVent/recorder';
import { usePrototype } from '@/prototype/PrototypeContext';
import { createSpeechToTextTransport } from '@/speechToText/transport';
import { colors, fonts, radius, spacing } from '@/theme';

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
  const insets = useSafeAreaInsets();
  const keyboardMetrics = useKeyboardMetrics();
  const {
    capsuleInput,
    setCapsuleInput,
    capsuleVoiceReady,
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
      const elapsed =
        status?.duration_ms ?? Date.now() - startedAtRef.current;
      setRecordingSeconds(Math.max(0, Math.floor(elapsed / 1000)));
      if (typeof status?.metering === 'number') {
        setRecordingMetering(status.metering);
      }
    }, 200);
    return true;
  }, [auth, recorder]);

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
          setCapsuleVoiceTranscript(transcript, effectiveDurationMs);
        }
      } catch {
        setVoiceError('这段语音没有成功转成文字，请重试。');
      } finally {
        await recorder.discard(audio).catch(() => undefined);
        setVoiceStage('idle');
      }
    },
    [auth, clearRecordingTimers, recorder, setCapsuleVoiceTranscript],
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

  const confirmedText = capsuleVoiceReady ? capsuleInput.trim() : '';
  const canGenerate =
    capsuleVoiceReady && confirmedText.length > 0 && voiceStage === 'idle';
  const normalizedLevel = Math.max(0.08, Math.min(1, (recordingMetering + 60) / 60));

  return (
    <Screen scroll={false} padded={false} bottomInset={false}>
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
        <ScrollView
          style={styles.flex}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.bodyContent}
        >
          <PageHeader title="情感胶囊" subtitle="先录下真实语气，确认文字后生成预览" />

          <View
            style={[
              styles.voiceNotice,
              capsuleVoiceReady && styles.voiceNoticeReady,
              voiceStage === 'recording' && styles.voiceNoticeRecording,
            ]}
          >
            <View style={styles.voiceNoticeIcon}>
              {voiceStage === 'transcribing' ? (
                <ActivityIndicator size="small" color={colors.lavenderDark} />
              ) : (
                <Ionicons
                  name={voiceStage === 'recording' ? 'mic' : 'mic-outline'}
                  size={19}
                  color={voiceStage === 'recording' ? colors.danger : colors.lavenderDark}
                />
              )}
            </View>
            <View style={styles.voiceNoticeCopy}>
              <Text style={styles.voiceNoticeTitle}>
                {voiceStage === 'recording'
                  ? `正在录音 ${recordingSeconds} 秒`
                  : voiceStage === 'transcribing'
                    ? '正在转成文字…'
                    : capsuleVoiceReady
                      ? '语音已转成文字'
                      : '先录一段语音给我'}
              </Text>
              <Text style={styles.voiceNoticeBody}>
                {voiceStage === 'recording'
                  ? cancelZone
                    ? '松开手指即可取消本次录音'
                    : '松开底部语音按钮自动转文字，上滑可取消'
                  : voiceStage === 'transcribing'
                    ? '转写完成后会自动清理临时录音，只保留整理用的文字。'
                    : capsuleVoiceReady
                      ? '请在下方确认或微调文字；如需重录，可再次按住底部语音按钮。'
                      : '请按住下方语音按钮说话；必须完成录音并转写后，才能预览和发送胶囊。'}
              </Text>
            </View>
          </View>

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
                ? '确认或微调转写后的文字…'
                : '按住下方语音按钮录音并转写后，文字会出现在这里'
            }
            placeholderTextColor="rgba(102,99,126,0.54)"
            style={[
              sharedStyles.input,
              styles.input,
              !capsuleVoiceReady && styles.inputLocked,
            ]}
          />
        </ScrollView>

        {voiceStage === 'recording' || voiceArmed ? (
          <View accessibilityLabel="正在录音" style={styles.recordingOverlay}>
            <LinearGradient
              colors={
                cancelZone
                  ? ['rgba(163,66,85,0)', 'rgba(163,66,85,0.22)', 'rgba(163,66,85,0.9)']
                  : ['rgba(111,116,216,0)', 'rgba(111,116,216,0.2)', 'rgba(80,86,188,0.92)']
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
              {cancelZone ? '松开取消' : '松开确认并转文字，上移取消'}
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
          <PrimaryButton
            label={canGenerate ? '整理成情感胶囊' : '先录制语音'}
            icon="sparkles-outline"
            disabled={!canGenerate}
            onPress={() => {
              if (!canGenerate) return;
              setCapsuleResult(confirmedText);
              router.push('/emotion/capsule-result');
            }}
          />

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
            {voiceStage === 'transcribing' ? (
              <ActivityIndicator size="small" color={colors.white} />
            ) : (
              <Ionicons
                name={cancelZone ? 'close-circle' : 'mic'}
                size={18}
                color={
                  voiceArmed || voiceStage === 'recording'
                    ? colors.white
                    : colors.lavenderDark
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
            没有录音的情感胶囊不能生成或发送；下一步为只读预览，确认后即可发送。
          </Text>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  bodyContent: {
    paddingHorizontal: spacing.x5,
    paddingTop: spacing.x3,
    paddingBottom: spacing.x4,
    gap: spacing.x4,
  },
  voiceNotice: {
    borderRadius: radius.medium,
    backgroundColor: 'rgba(255,255,255,0.68)',
    padding: spacing.x3,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x3,
  },
  voiceNoticeReady: {
    backgroundColor: 'rgba(236,240,255,0.9)',
    borderWidth: 1,
    borderColor: 'rgba(111,116,216,0.16)',
  },
  voiceNoticeRecording: {
    backgroundColor: 'rgba(255,235,238,0.92)',
    borderWidth: 1,
    borderColor: 'rgba(163,66,85,0.28)',
  },
  voiceError: {
    color: colors.danger,
    fontFamily: fonts.body,
    fontSize: 11,
    textAlign: 'center',
  },
  voiceNoticeIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: 'rgba(102,99,126,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  voiceNoticeCopy: {
    flex: 1,
    gap: 2,
  },
  voiceNoticeTitle: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '700',
  },
  voiceNoticeBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
    lineHeight: 16,
  },
  input: {
    minHeight: 190,
    textAlignVertical: 'top',
    paddingTop: spacing.x4,
  },
  inputLocked: {
    opacity: 0.64,
    backgroundColor: 'rgba(245,244,250,0.78)',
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
    minHeight: 56,
    borderRadius: 24,
    paddingHorizontal: spacing.x4,
    backgroundColor: colors.lavenderDark,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x3,
  },
  recordingBubbleCancel: {
    backgroundColor: colors.danger,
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
    backgroundColor: colors.white,
  },
  recordingDuration: {
    minWidth: 32,
    color: colors.white,
    fontFamily: fonts.body,
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'right',
  },
  recordingHint: {
    color: colors.white,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  bottomDock: {
    paddingHorizontal: spacing.x5,
    paddingTop: spacing.x3,
    gap: spacing.x2,
    backgroundColor: 'rgba(250,249,255,0.94)',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  voiceHoldBar: {
    minHeight: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(241,239,255,0.96)',
    borderWidth: 1,
    borderColor: 'rgba(111,116,216,0.24)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
  },
  voiceHoldBarActive: {
    backgroundColor: colors.lavender,
    borderColor: colors.lavender,
  },
  voiceHoldBarCancel: {
    backgroundColor: colors.danger,
    borderColor: colors.danger,
  },
  voiceHoldText: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 15,
    fontWeight: '700',
  },
  voiceHoldTextActive: {
    color: colors.white,
  },
  disclaimer: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
    textAlign: 'center',
  },
});
