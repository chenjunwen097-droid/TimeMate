import { useEffect, useRef, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from 'expo-audio';
import {
  CAPSULE_MAX_AUDIO_SECONDS,
  canProceedToPreview,
  clampScheduleMs,
  createEmptyCapsuleDraft,
  floorToMinuteMs,
  formatCapsuleScheduleLabel,
  getCapsuleScheduleParts,
  stepCapsuleScheduleField,
  validateCapsuleSchedule,
  type CapsuleScheduleField,
  type CapsuleDraft,
} from '../state/capsule';
import { transcribeAudioUri } from '../media/transcribeClient';
import { isPlaceholderTranscript } from '../state/capsuleSend';
import { PEARL_GLOW_TOKENS, useThemeMode, useThemeTokens } from '../theme';
import { pearl } from '../theme/pearl';
import { Mic, Square, SquareCheck, X } from 'lucide-react-native';
import {
  DangerButton,
  GhostButton,
  IconButton,
  PrimaryButton,
  SecondaryButton,
} from './Buttons';
import { GlassSurface } from './GlassSurface';
import { PearlReflections } from './PearlReflections';

export interface CapsuleSealSheetProps {
  visible: boolean;
  initialDraft?: CapsuleDraft | null;
  onClose: () => void;
  onPreview: (draft: CapsuleDraft) => void;
}

const HOUR_MS = 60 * 60 * 1000;

const SCHEDULE_FIELDS: { field: CapsuleScheduleField; label: string }[] = [
  { field: 'year', label: '年' },
  { field: 'month', label: '月' },
  { field: 'day', label: '日' },
  { field: 'hour', label: '时' },
  { field: 'minute', label: '分' },
];

/**
 * Opaque capsule sealing drawer (`spec.md` §2.3.10 & §6.2):
 * - Text-only OR voice-only supported (recording is strictly optional).
 * - Schedule clamped to `[now (minute), now + 72h]`.
 */
export function CapsuleSealSheet({
  visible,
  initialDraft,
  onClose,
  onPreview,
}: CapsuleSealSheetProps) {
  const tokens = useThemeTokens();
  const light = useThemeMode() === 'light';
  const { height: windowHeight, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const maxHeight = Math.min(Math.round(windowHeight * 0.92), windowHeight - insets.top - 8);
  const stackVoice = light && fontScale > 1.3;
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);

  const [content, setContent] = useState('');
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioDurationSec, setAudioDurationSec] = useState<number | null>(null);
  const [transcript, setTranscript] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordElapsedSec, setRecordElapsedSec] = useState(0);
  const [scheduleMode, setScheduleMode] = useState<'immediate' | 'scheduled'>('immediate');
  const [scheduleBaseMs, setScheduleBaseMs] = useState(() => floorToMinuteMs(Date.now()));
  const [scheduledMs, setScheduledMs] = useState(() =>
    clampScheduleMs(Date.now() + HOUR_MS, Date.now()),
  );
  const [error, setError] = useState<string | null>(null);
  const [transcribing, setTranscribing] = useState(false);

  const tickTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordStartRef = useRef<number>(0);

  const clearTick = () => {
    if (tickTimerRef.current) {
      clearInterval(tickTimerRef.current);
      tickTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (!visible) {
      clearTick();
      return;
    }
    const seed = initialDraft ?? createEmptyCapsuleDraft();
    const nowMin = floorToMinuteMs(Date.now());
    setContent(seed.content);
    setAudioUrl(seed.audioUrl);
    setAudioDurationSec(seed.audioDurationSec);
    setTranscript(isPlaceholderTranscript(seed.transcript) ? null : seed.transcript);
    setScheduleMode(seed.scheduleMode);
    setScheduleBaseMs(nowMin);
    setScheduledMs(
      seed.scheduledDeliverAt
        ? clampScheduleMs(Date.parse(seed.scheduledDeliverAt), nowMin)
        : clampScheduleMs(nowMin + HOUR_MS, nowMin),
    );
    setIsRecording(false);
    setRecordElapsedSec(0);
    setError(null);
  }, [visible, initialDraft]);

  useEffect(() => {
    return () => {
      clearTick();
    };
  }, []);

  const stopRecording = async () => {
    clearTick();
    try {
      await recorder.stop();
      const elapsed = Math.min(
        CAPSULE_MAX_AUDIO_SECONDS,
        Math.max(1, Math.round((Date.now() - recordStartRef.current) / 1000)),
      );
      setIsRecording(false);
      setAudioUrl(recorder.uri ?? null);
      setAudioDurationSec(elapsed);
      setRecordElapsedSec(elapsed);
    } catch {
      setIsRecording(false);
      setError('结束录音失败，请重试');
    }
  };

  const handleToggleRecording = async () => {
    if (isRecording) {
      await stopRecording();
      return;
    }
    setError(null);
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setError('需要麦克风权限才能录制可选原声，你也可以直接写文字封存');
        return;
      }
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
      await recorder.prepareToRecordAsync();
      recordStartRef.current = Date.now();
      setRecordElapsedSec(0);
      setIsRecording(true);
      recorder.record();

      clearTick();
      tickTimerRef.current = setInterval(() => {
        const secs = Math.floor((Date.now() - recordStartRef.current) / 1000);
        if (secs >= CAPSULE_MAX_AUDIO_SECONDS) {
          void stopRecording();
          return;
        }
        setRecordElapsedSec(secs);
      }, 250);
    } catch {
      setIsRecording(false);
      setError('当前环境暂无法开启录音，仍可直接输入文字封存');
    }
  };

  const getFreshBaseMs = () => Math.max(scheduleBaseMs, floorToMinuteMs(Date.now()));

  const stepSchedule = (field: CapsuleScheduleField, delta: 1 | -1) => {
    const freshBase = getFreshBaseMs();
    setScheduleBaseMs(freshBase);
    const result = stepCapsuleScheduleField(scheduledMs, field, delta, freshBase);
    setScheduledMs(result.ms);
    setError(result.error);
  };

  const handlePreview = () => {
    if (isRecording) {
      setError('请先结束当前录音再预览封存');
      return;
    }
    if (!canProceedToPreview({ content, audioUrl })) {
      setError('写一段话或录一段原声（二选一即可）后再封存');
      return;
    }
    const freshBase = getFreshBaseMs();
    setScheduleBaseMs(freshBase);
    const scheduledDeliverAt =
      scheduleMode === 'scheduled' ? new Date(scheduledMs).toISOString() : null;
    const scheduleCheck = validateCapsuleSchedule(scheduledDeliverAt, freshBase);
    if (!scheduleCheck.valid) {
      setError(scheduleCheck.error);
      return;
    }

    setError(null);
    onPreview({
      // #69 去掉心情选择：draft emotion 恒为空（后端字段留空不回收）。
      emotion: null,
      content,
      audioUrl,
      audioDurationSec,
      transcript,
      scheduleMode,
      scheduledDeliverAt,
    });
  };

  if (!visible) {
    return null;
  }

  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <View style={[styles.backdrop, light && pearl.scrim]}>
        <GlassSurface
          level="L2"
          opaque
          borderRadius={28}
          style={[styles.sheetOuter, light && styles.lightSheet, { maxHeight }]}
          contentStyle={[
            styles.sheetContent,
            { maxHeight: maxHeight - 2, paddingBottom: Math.max(24, insets.bottom + 8) },
          ]}
        >
          {light && <LinearGradient pointerEvents="none" colors={pearl.warm} style={StyleSheet.absoluteFill} />}
          <View style={[styles.header, light && styles.lightHeader]}>
            {light && (
              <Image
                accessible={false}
                source={require('../../assets/home/artifact-capsule-light.png')}
                resizeMode="contain"
                style={[styles.capsule, pearl.capsuleArt]}
              />
            )}
            <Text accessibilityRole="header" style={[styles.title, { color: tokens.textPrimary }, light && pearl.sectionTitle, light && styles.grow]}>
              封存一枚情感胶囊
            </Text>
            <IconButton icon={X} label="关闭" size={light ? 36 : 32} onPress={onClose} />
          </View>

          <KeyboardAwareScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
          >
            {/* Letter Text (text-only supported) */}
            <Text style={[styles.label, { color: tokens.textSecondary }, light && styles.lightLabel]}>信件正文</Text>
            <TextInput
              accessibilityLabel="信件正文"
              value={content}
              onChangeText={setContent}
              placeholder="写下想留给此刻或未来 TA 的话（不强制录音）"
              placeholderTextColor={tokens.textSecondary}
              multiline
              style={[styles.textInput, { color: tokens.textPrimary, borderColor: tokens.l1Border }, light && pearl.field, light && styles.letter]}
            />

            {/* Optional Voice Recording */}
            <Text style={[styles.label, { color: tokens.textSecondary }, light && styles.lightLabel]}>
              封存原声（可选，最长 {CAPSULE_MAX_AUDIO_SECONDS} 秒）
            </Text>
            <View style={[styles.voiceRow, stackVoice && styles.stacked]}>
              {isRecording ? (
                <DangerButton
                  flex={!stackVoice}
                  compact
                  label={`结束录音（${recordElapsedSec}s）`}
                  icon={Mic}
                  onPress={() => void handleToggleRecording()}
                />
              ) : (
                <SecondaryButton
                  flex={!stackVoice}
                  compact
                  label={
                    audioUrl ? `重新录制（已录 ${audioDurationSec ?? 0}s）` : '录制一段原声'
                  }
                  icon={Mic}
                  onPress={() => void handleToggleRecording()}
                />
              )}
              {audioUrl && !isRecording ? (
                <DangerButton
                  compact
                  label="移除"
                  onPress={() => {
                    setAudioUrl(null);
                    setAudioDurationSec(null);
                    setTranscript(null);
                  }}
                />
              ) : null}
            </View>
            {audioUrl ? (
              <GhostButton
                compact
                align="flex-start"
                label={
                  transcribing
                    ? '转文字中…'
                    : transcript
                      ? '已附带转文字预览（拆封前全脱敏）'
                      : '可选：封存时附带转文字预览'
                }
                icon={transcript ? SquareCheck : Square}
                color={tokens.textSecondary}
                onPress={() => {
                  if (transcript) {
                    setTranscript(null);
                    return;
                  }
                  if (!audioUrl || transcribing) return;
                  setTranscribing(true);
                  setError(null);
                  transcribeAudioUri(audioUrl, audioDurationSec ?? 1)
                    .then(setTranscript)
                    .catch(() =>
                      setError('转文字暂时不可用，可先只封存原声。'),
                    )
                    .finally(() => setTranscribing(false));
                }}
              />
            ) : null}
            {transcript ? (
              <Text style={[styles.transcriptPreview, { color: tokens.textSecondary }]}>
                {transcript}
              </Text>
            ) : null}

            {/* Schedule Picker: Immediate to +3 days (72h) minute precision */}
            <Text style={[styles.label, { color: tokens.textSecondary }, light && styles.lightLabel]}>寄出时间</Text>
            <View style={[styles.modeRow, light && pearl.halo, light && styles.lightModes]}>
              {(['immediate', 'scheduled'] as const).map(mode => {
                const selected = scheduleMode === mode;
                return (
                  <Pressable
                    key={mode}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    aria-pressed={selected}
                    onPress={() => setScheduleMode(mode)}
                    style={[
                      styles.modeChip,
                      { borderColor: tokens.l1Border },
                      light ? styles.lightChip : selected && {
                        backgroundColor: tokens.tabBarActiveBg,
                        borderColor: tokens.textAccent,
                      },
                    ]}
                  >
                    {light && selected && <LinearGradient colors={PEARL_GLOW_TOKENS.tabHoney} style={styles.honey} />}
                    {light && selected && <PearlReflections radius={21} kind="control" />}
                    <Text style={[styles.modeText, {
                      color: !selected ? tokens.textSecondary : light ? tokens.textPrimary : tokens.textAccent,
                    }]}>
                      {mode === 'immediate' ? '立即寄出' : '定时寄出（3 天内）'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {scheduleMode === 'scheduled' ? (
              <View style={[styles.scheduleBox, { borderColor: tokens.l1Border }, light && pearl.halo]}>
                <Text style={[styles.scheduleValue, { color: tokens.textPrimary }]}>
                  {formatCapsuleScheduleLabel(new Date(scheduledMs).toISOString())}
                </Text>
                {/* 自绘年月日时分步进选择器（无 datetimepicker 依赖）：过去/超 72h 拦截不改值 */}
                <View style={[styles.pickerRow, light && styles.wrap]}>
                  {SCHEDULE_FIELDS.map(({ field, label }) => {
                    const parts = getCapsuleScheduleParts(scheduledMs);
                    const value =
                      field === 'year'
                        ? String(parts.year)
                        : String(parts[field]).padStart(2, '0');
                    return (
                      <View key={field} style={[styles.pickerCol, light && {
                        minWidth: Math.max(44, (field === 'year' ? 54 : 36) * fontScale),
                      }]}>
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => stepSchedule(field, 1)}
                          hitSlop={light ? 0 : 6}
                          accessibilityLabel={`${label}加一`}
                          style={[styles.pickerStep, { borderColor: tokens.l1Border }, light && styles.lightStep]}
                        >
                          <Text style={{ color: tokens.textAccent, fontSize: light ? 18 : 13 }}>＋</Text>
                        </Pressable>
                        <Text style={[styles.pickerValue, { color: tokens.textPrimary }]}>
                          {value}
                          <Text style={{ color: tokens.textSecondary, fontSize: 11 }}>{label}</Text>
                        </Text>
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => stepSchedule(field, -1)}
                          hitSlop={light ? 0 : 6}
                          accessibilityLabel={`${label}减一`}
                          style={[styles.pickerStep, { borderColor: tokens.l1Border }, light && styles.lightStep]}
                        >
                          <Text style={{ color: tokens.textSecondary, fontSize: light ? 18 : 13 }}>－</Text>
                        </Pressable>
                      </View>
                    );
                  })}
                </View>
                <Text style={[styles.scheduleHint, { color: tokens.textSecondary }, light && styles.caption]}>
                  可选未来 3 天（72 小时）内，精确到分钟
                </Text>
              </View>
            ) : null}

            {error ? <Text accessibilityRole="alert" style={[styles.error, { color: tokens.danger }]}>{error}</Text> : null}

          </KeyboardAwareScrollView>
          {/* CTA 在滚动区外：一屏内恒可见 */}
          <PrimaryButton
            label="预览并封存"
            onPress={handlePreview}
            height={48}
            style={styles.ctaWrap}
          />
        </GlassSurface>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  lightSheet: { maxWidth: 632, alignSelf: 'center' },
  lightHeader: { gap: 9 },
  grow: { flex: 1 },
  capsule: { width: 42, height: 42 },
  lightLabel: { fontSize: 14, lineHeight: 20, color: pearl.pageTitle.color },
  letter: { minHeight: 108, lineHeight: 23, backgroundColor: 'rgba(255,255,255,0.76)' },
  stacked: { flexDirection: 'column' },
  lightModes: { gap: 4, padding: 3, borderRadius: 26 },
  lightChip: { height: 'auto', minHeight: 44, paddingVertical: 6, borderWidth: 0 },
  honey: { ...StyleSheet.absoluteFill, borderRadius: 22 },
  modeText: { fontSize: 13, fontWeight: '600', textAlign: 'center' },
  wrap: { flexWrap: 'wrap', rowGap: 12 },
  lightStep: { minHeight: 44, height: 'auto', borderRadius: 14, backgroundColor: '#FFFCF7' },
  caption: { fontSize: 12, lineHeight: 18 },
  transcriptPreview: { fontSize: 13, lineHeight: 19 },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(10,6,3,0.72)',
    justifyContent: 'flex-end',
  },
  sheetOuter: {
    width: '100%',
  },
  sheetContent: {
    flexShrink: 1,
    minHeight: 0,
    paddingHorizontal: 18,
    paddingTop: 18,
    gap: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: { fontSize: 18, fontWeight: '700' },
  scroll: { flexShrink: 1 },
  scrollContent: { gap: 10, paddingBottom: 12 },
  label: { fontSize: 12, fontWeight: '600', marginTop: 4 },
  textInput: {
    minHeight: 84,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    fontSize: 14,
    textAlignVertical: 'top',
  },
  voiceRow: { flexDirection: 'row', gap: 8 },
  modeRow: { flexDirection: 'row', gap: 10 },
  modeChip: {
    flex: 1,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scheduleBox: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    gap: 10,
  },
  scheduleValue: {
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  pickerRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 6 },
  pickerCol: { flex: 1, alignItems: 'center', gap: 4 },
  pickerStep: {
    width: '100%',
    height: 30,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerValue: { fontSize: 15, fontWeight: '700' },
  scheduleHint: { fontSize: 11, textAlign: 'center' },
  error: { fontSize: 12 },
  ctaWrap: { height: 48, marginTop: 6 },
});
