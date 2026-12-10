import { Ionicons } from '@expo/vector-icons';
import { useDoll } from '@/doll/DollProvider';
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
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useOptionalAuth } from '@/auth/AuthContext';
import { PageHeader, Screen, useSharedStyles } from '@/components/AppChrome';
import { CapsuleBottleView } from '@/components/emotion/CapsuleBottleView';
import { CapsuleSeaBackground } from '@/components/emotion/CapsuleSeaBackground';
import { CapsuleUnsealSheet } from '@/components/emotion/CapsuleUnsealSheet';
import {
  bottleColorForState,
  bottleStateFor,
  capsuleBottleFromMemory,
  capsuleStateLabel,
  classifyCapsuleSea,
  formatCapsuleDuration,
  SEA_QUOTAS,
  type CapsuleBottle,
} from '@/components/emotion/capsuleSea';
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
import { resolveEmotion } from '@/prototype/fixtures';
import { usePrototype } from '@/prototype/PrototypeContext';
import { createSpeechToTextTransport } from '@/speechToText/transport';
import { fonts, radius, spacing, type ThemeColors } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';
import type { TimeMateTheme } from '@/theme/themeTokens';
import type { EmotionKey } from '@/prototype/types';

const RECORD_HOLD_MS = 60;

/** 录音抽屉里的心情贴纸选择（仅随本次封存展示；发送接口不携带情绪字段，见报告）。 */
const STICKER_KEYS: EmotionKey[] = ['missing', 'joy', 'calm', 'cozy', 'tired', 'sad'];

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
  const { colors: themeColors, theme, isDark } = useTheme();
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
    commonMemories,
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
  const { authorizeDollPlayback } = useDoll();
  const [loadedPreviewUri, setLoadedPreviewUri] = useState<string | null>(null);
  const [voiceStage, setVoiceStage] = useState<'idle' | 'recording' | 'transcribing'>('idle');
  const [voiceArmed, setVoiceArmed] = useState(false);
  const [cancelZone, setCancelZone] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordingMetering, setRecordingMetering] = useState(-45);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  // ---- 漂流瓶海状态 ----
  const [tab, setTab] = useState<'incoming' | 'mine'>('incoming');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selected, setSelected] = useState<CapsuleBottle | null>(null);
  const [openedIds, setOpenedIds] = useState<ReadonlySet<string>>(new Set());
  const [listenedIds, setListenedIds] = useState<ReadonlySet<string>>(new Set());
  const [seabedOpen, setSeabedOpen] = useState(false);
  const [yearbookOpen, setYearbookOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [dollBusy, setDollBusy] = useState(false);
  const [loadedBottleUri, setLoadedBottleUri] = useState<string | null>(null);
  const [stickerKey, setStickerKey] = useState<EmotionKey>('missing');

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast || process.env.JEST_WORKER_ID) return undefined;
    const timer = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(timer);
  }, [toast]);

  const bottles = useMemo<CapsuleBottle[]>(
    () =>
      commonMemories
        .filter((entry) => entry.kind === 'capsule')
        .map((entry) => {
          const bottle = capsuleBottleFromMemory(entry);
          return {
            ...bottle,
            opened: bottle.opened || openedIds.has(bottle.id),
            listened: bottle.listened || listenedIds.has(bottle.id),
          };
        }),
    [commonMemories, openedIds, listenedIds],
  );
  const [nowMs] = useState(() => Date.now());
  const sea = useMemo(() => classifyCapsuleSea(bottles, nowMs), [bottles, nowMs]);

  const openBottle = useCallback((bottle: CapsuleBottle) => {
    // 拆封：点开即视为已拆封；关闭浮层后退回浅滩（未收听不标记已听）。
    setOpenedIds((current) => new Set(current).add(bottle.id));
    setSelected(bottle);
  }, []);

  const handlePlayOnDoll = useCallback(async () => {
    if (!selected || dollBusy) return;
    setDollBusy(true);
    try {
      await authorizeDollPlayback(selected.sourceId);
      setListenedIds((current) => new Set(current).add(selected.id));
      setSelected(null);
      showToast('已授权玩偶播放，5 分钟内有效');
    } catch {
      showToast('玩偶播放授权失败，请稍后再试');
    } finally {
      setDollBusy(false);
    }
  }, [selected, dollBusy, authorizeDollPlayback, showToast]);

  const handlePlayOnPhone = useCallback(() => {
    if (!selected) return;
    if (!selected.audioUri) {
      // 演示数据与旧条目没有原声音频：不编造播放，只给轻量提示。
      showToast('这枚胶囊没有可直接播放的原声（演示数据仅含文字）');
      return;
    }
    if (voiceStatus.playing && loadedBottleUri === selected.audioUri) {
      voicePlayer.pause();
      return;
    }
    if (loadedBottleUri !== selected.audioUri || voiceStatus.didJustFinish) {
      voicePlayer.replace(selected.audioUri);
      setLoadedBottleUri(selected.audioUri);
    }
    voicePlayer.play();
    setListenedIds((current) => new Set(current).add(selected.id));
    setSelected(null);
    showToast('正在手机上播放');
  }, [selected, voiceStatus.playing, voiceStatus.didJustFinish, loadedBottleUri, voicePlayer, showToast]);

  const closeDrawer = useCallback(() => {
    if (voiceStage !== 'idle') return;
    setDrawerOpen(false);
  }, [voiceStage]);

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

  // 长按蓄力光环（简化版视觉反馈）：录音开始后 3 秒内光环由琥珀渐变为珊瑚红。
  // 录音仍按既有 60ms 起录，不以 3 秒为门槛；光环只是视觉反馈。
  const [chargeAnim] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (process.env.JEST_WORKER_ID) return undefined;
    if (voiceStage !== 'recording') {
      chargeAnim.setValue(0);
      return undefined;
    }
    chargeAnim.setValue(0);
    const anim = Animated.timing(chargeAnim, {
      toValue: 1,
      duration: 3000,
      useNativeDriver: false,
    });
    anim.start();
    return () => anim.stop();
  }, [voiceStage, chargeAnim]);
  const chargeColor = chargeAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['#FFB864', '#E07A6B'],
  });
  const chargeWidth = chargeAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  const renderBottleRow = (items: CapsuleBottle[], floating: boolean, scale: number) => (
    <View style={styles.bottleRow}>
      {items.map((bottle) => (
        <CapsuleBottleView
          key={bottle.id}
          bottle={bottle}
          isDark={isDark}
          floating={floating}
          scale={scale}
          onPress={openBottle}
        />
      ))}
    </View>
  );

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
        <View style={styles.flex}>
          <CapsuleSeaBackground isDark={isDark} />

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.seaContent}
          >
            <PageHeader
              title="情感胶囊"
              subtitle={'漂流瓶海 · 每一枚心事都有自己的深度'}
            />

            <View style={styles.tabRow}>
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: tab === 'incoming' }}
                onPress={() => setTab('incoming')}
                style={[styles.tab, tab === 'incoming' && styles.tabActive]}
              >
                <Text
                  style={[
                    styles.tabText,
                    { color: tab === 'incoming' ? theme.text.onCta : theme.text.primary },
                  ]}
                >
                  TA 寄来的海
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: tab === 'mine' }}
                onPress={() => setTab('mine')}
                style={[styles.tab, tab === 'mine' && styles.tabActive]}
              >
                <Text
                  style={[
                    styles.tabText,
                    { color: tab === 'mine' ? theme.text.onCta : theme.text.primary },
                  ]}
                >
                  我寄出的
                </Text>
              </Pressable>
            </View>

            {tab === 'incoming' ? (
              <>
                <View style={styles.section}>
                  <View style={styles.sectionHeader}>
                    <Text style={[styles.sectionTitle, { color: isDark ? '#F4C482' : '#8A5A2B' }]}>
                      海面 · 未拆
                    </Text>
                    <Text style={[styles.sectionCount, { color: theme.text.secondary }]}>
                      {sea.surface.length}/{SEA_QUOTAS.surface}
                    </Text>
                  </View>
                  {sea.surface.length === 0 ? (
                    <View style={styles.emptySea}>
                      <Text style={[styles.emptySeaText, { color: theme.text.secondary }]}>
                        海面很安静，等待下一枚漂来的心事
                      </Text>
                    </View>
                  ) : (
                    renderBottleRow(sea.surface, true, 1)
                  )}
                </View>

                <View style={styles.section}>
                  <View style={styles.sectionHeader}>
                    <Text style={[styles.sectionTitle, { color: isDark ? '#A9C2E8' : '#5A82BD' }]}>
                      浅滩 · 已拆未听
                    </Text>
                    <Text style={[styles.sectionCount, { color: theme.text.secondary }]}>
                      {sea.shallows.length}/{SEA_QUOTAS.shallows}
                    </Text>
                  </View>
                  {sea.shallows.length === 0 ? (
                    <Text style={[styles.emptyNote, { color: theme.text.secondary }]}>
                      浅滩暂无已拆未听的胶囊
                    </Text>
                  ) : (
                    renderBottleRow(sea.shallows, false, 0.85)
                  )}
                </View>

                <View style={styles.section}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`海底归档，沉睡着 ${sea.seabed.length} 枚旧胶囊`}
                    onPress={() => setSeabedOpen((prev) => !prev)}
                    style={[
                      styles.seabedBar,
                      {
                        backgroundColor: isDark ? 'rgba(18,11,6,0.55)' : 'rgba(255,251,244,0.55)',
                        borderColor: theme.border.subtle,
                      },
                    ]}
                  >
                    <Ionicons
                      name="layers-outline"
                      size={16}
                      color={theme.text.secondary}
                    />
                    <Text style={[styles.seabedBarText, { color: theme.text.primary }]}>
                      海底归档 · 沉睡着 {sea.seabed.length} 枚旧胶囊
                    </Text>
                    <Ionicons
                      name={seabedOpen ? 'chevron-down' : 'chevron-forward'}
                      size={16}
                      color={theme.text.secondary}
                    />
                  </Pressable>

                  {seabedOpen ? (
                    <>
                      {sea.seabed.length === 0 ? (
                        <Text style={[styles.emptyNote, { color: theme.text.secondary }]}>
                          海底还没有沉睡的旧胶囊
                        </Text>
                      ) : (
                        renderBottleRow(sea.seabed, false, 0.85)
                      )}
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => setYearbookOpen((prev) => !prev)}
                        style={styles.yearbookEntry}
                      >
                        <Ionicons name="book-outline" size={15} color={theme.text.accent} />
                        <Text style={[styles.yearbookText, { color: theme.text.accent }]}>
                          年轮册 {yearbookOpen ? '▾' : '›'}
                        </Text>
                      </Pressable>
                      {yearbookOpen ? (
                        <View style={styles.yearbookList}>
                          {sea.seabed.map((bottle) => (
                            <View key={bottle.id} style={styles.yearbookRow}>
                              <View
                                style={[
                                  styles.yearbookDot,
                                  { backgroundColor: bottleColorForState(bottleStateFor(bottle), isDark) },
                                ]}
                              />
                              <Text style={[styles.yearbookRowText, { color: theme.text.primary }]}>
                                {bottle.dateLabel} · {bottle.senderName} ·{' '}
                                {formatCapsuleDuration(bottle.durationSeconds)} ·{' '}
                                {capsuleStateLabel(bottleStateFor(bottle))}
                              </Text>
                            </View>
                          ))}
                        </View>
                      ) : null}
                    </>
                  ) : null}
                </View>
              </>
            ) : (
              <View style={styles.section}>
                <View style={styles.sectionHeader}>
                  <Text style={[styles.sectionTitle, { color: isDark ? '#F4C482' : '#8A5A2B' }]}>
                    我寄出的胶囊
                  </Text>
                  <Text style={[styles.sectionCount, { color: theme.text.secondary }]}>
                    {sea.mine.length} 枚
                  </Text>
                </View>
                {sea.mine.length === 0 ? (
                  <Text style={[styles.emptyNote, { color: theme.text.secondary }]}>
                    你还没有寄出胶囊，封存第一枚吧
                  </Text>
                ) : (
                  sea.mine.map((bottle) => (
                    <View
                      key={bottle.id}
                      accessibilityLabel={`我寄出的胶囊，${bottle.durationSeconds}秒`}
                      style={[
                        styles.mineRow,
                        {
                          backgroundColor: isDark ? 'rgba(18,11,6,0.5)' : 'rgba(255,251,244,0.6)',
                          borderColor: theme.border.subtle,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.mineDot,
                          { backgroundColor: bottleColorForState(bottleStateFor(bottle), isDark) },
                        ]}
                      />
                      <View style={styles.mineCopy}>
                        <Text numberOfLines={2} style={[styles.mineBody, { color: theme.text.primary }]}>
                          {bottle.body}
                        </Text>
                        <Text style={[styles.mineMeta, { color: theme.text.secondary }]}>
                          {`${formatCapsuleDuration(bottle.durationSeconds)} · ${bottle.dateLabel} · 已寄出`}
                        </Text>
                      </View>
                    </View>
                  ))
                )}
              </View>
            )}
          </ScrollView>

          <View
            style={[
              styles.bottomBar,
              {
                backgroundColor: isDark ? 'rgba(30,20,11,0.72)' : 'rgba(255,251,244,0.78)',
                borderTopColor: theme.border.subtle,
                paddingBottom: composerBottomPadding(insets.bottom),
              },
            ]}
          >
            <Pressable
              accessibilityRole="button"
              onPress={() => setDrawerOpen(true)}
              style={({ pressed }) => [
                styles.sealButton,
                theme.shadow.ctaBloom,
                pressed && styles.capsuleCtaPressed,
              ]}
            >
              <LinearGradient
                colors={theme.accent.cta}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={StyleSheet.absoluteFill}
              />
              <Ionicons name="mic-outline" size={18} color={theme.text.onCta} />
              <Text style={[styles.sealButtonText, { color: theme.text.onCta }]}>
                封存一枚新胶囊
              </Text>
            </Pressable>
            <Text style={[styles.bottomBarHint, { color: theme.text.secondary }]}>
              按住录音 · 转写后封存，飘入「我寄出的」
            </Text>
          </View>

          {drawerOpen ? (
            <View style={styles.drawerOverlay}>
              <Pressable
                accessibilityLabel="关闭录音抽屉"
                onPress={closeDrawer}
                style={StyleSheet.absoluteFill}
              >
                <View style={styles.drawerBackdrop} />
              </Pressable>
              <View
                style={[
                  styles.drawerSheet,
                  { backgroundColor: theme.surface.l1, borderTopColor: theme.border.subtle },
                ]}
              >
                <ScrollView
                  showsVerticalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={styles.drawerContent}
                >
                  <View style={styles.drawerHandle} />
                  <View style={styles.drawerHeader}>
                    <Text style={[styles.drawerTitle, { color: theme.text.primary }]}>
                      封存一枚新胶囊
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="关闭录音抽屉"
                      onPress={closeDrawer}
                      style={styles.drawerClose}
                    >
                      <Ionicons name="close" size={18} color={theme.text.secondary} />
                    </Pressable>
                  </View>

                  <View style={styles.stickerRow}>
                    <Text style={[styles.stickerLabel, { color: theme.text.secondary }]}>
                      本次心情贴纸
                    </Text>
                    {STICKER_KEYS.map((key) => {
                      const emotion = resolveEmotion(key);
                      const active = stickerKey === key;
                      return (
                        <Pressable
                          key={key}
                          accessibilityRole="button"
                          accessibilityLabel={`心情贴纸${emotion.label}`}
                          accessibilityState={{ selected: active }}
                          onPress={() => setStickerKey(key)}
                          style={[
                            styles.stickerChip,
                            { backgroundColor: active ? emotion.tint : theme.surface.nested },
                            active && { borderColor: emotion.color },
                          ]}
                        >
                          <Text style={[styles.stickerChipText, { color: emotion.color }]}>
                            {emotion.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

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

                  {(voiceArmed || voiceStage === 'recording') && !cancelZone ? (
                    <View style={styles.chargeBar}>
                      <View style={styles.chargeTrack}>
                        <Animated.View
                          style={[styles.chargeFill, { width: chargeWidth, backgroundColor: chargeColor }]}
                        />
                      </View>
                      <Text style={[styles.chargeHint, { color: theme.text.secondary }]}>
                        长按蓄力中，琥珀光环正转为珊瑚红
                      </Text>
                    </View>
                  ) : null}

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

                  <View style={styles.bottomDock}>
                    <Pressable
                      accessibilityRole="button"
                      disabled={!canGenerate}
                      onPress={() => {
                        if (!canGenerate) return;
                        voicePlayer.pause();
                        setCapsuleResult(confirmedText);
                        setDrawerOpen(false);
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
                </ScrollView>
              </View>
            </View>
          ) : null}

          {selected ? (
            <CapsuleUnsealSheet
              bottle={selected}
              isDark={isDark}
              colors={themeColors}
              theme={theme}
              dollBusy={dollBusy}
              onPlayOnDoll={() => void handlePlayOnDoll()}
              onPlayOnPhone={handlePlayOnPhone}
              onClose={() => setSelected(null)}
            />
          ) : null}

          {toast ? (
            <View pointerEvents="none" style={styles.toastWrap}>
              <View style={[styles.toast, { backgroundColor: theme.surface.l1, borderColor: theme.border.subtle }]}>
                <Text style={[styles.toastText, { color: theme.text.primary }]}>{toast}</Text>
              </View>
            </View>
          ) : null}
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
  seaContent: {
    paddingHorizontal: spacing.x5,
    paddingTop: spacing.x3,
    paddingBottom: 110,
    gap: spacing.x4,
  },
  tabRow: {
    flexDirection: 'row',
    gap: spacing.x2,
    backgroundColor: theme.surface.l1,
    borderRadius: radius.pill,
    padding: 4,
    borderWidth: 1,
    borderColor: theme.border.subtle,
  },
  tab: {
    flex: 1,
    minHeight: 38,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabActive: {
    backgroundColor: theme.accent.cta[1],
  },
  tabText: {
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '700',
  },
  section: {
    gap: spacing.x3,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontFamily: fonts.display,
    fontSize: 15,
    fontWeight: '700',
  },
  sectionCount: {
    fontFamily: fonts.body,
    fontSize: 11,
  },
  bottleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    minHeight: 96,
  },
  emptySea: {
    minHeight: 120,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: theme.border.subtle,
    borderStyle: 'dashed',
  },
  emptySeaText: {
    fontFamily: fonts.body,
    fontSize: 13,
    textAlign: 'center',
    paddingHorizontal: spacing.x4,
  },
  emptyNote: {
    fontFamily: fonts.body,
    fontSize: 12,
    textAlign: 'center',
    paddingVertical: spacing.x2,
  },
  seabedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
    borderRadius: radius.medium,
    borderWidth: 1,
    paddingHorizontal: spacing.x4,
    paddingVertical: spacing.x3,
  },
  seabedBarText: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '700',
  },
  yearbookEntry: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: spacing.x2,
  },
  yearbookText: {
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '700',
  },
  yearbookList: {
    gap: spacing.x2,
    paddingTop: spacing.x1,
  },
  yearbookRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
  },
  yearbookDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  yearbookRowText: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
  },
  mineRow: {
    flexDirection: 'row',
    gap: spacing.x3,
    borderRadius: radius.medium,
    borderWidth: 1,
    padding: spacing.x3,
    alignItems: 'flex-start',
  },
  mineDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginTop: 4,
  },
  mineCopy: {
    flex: 1,
    gap: 4,
  },
  mineBody: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 20,
  },
  mineMeta: {
    fontFamily: fonts.body,
    fontSize: 11,
  },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.x5,
    paddingTop: spacing.x3,
    gap: spacing.x1,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  sealButton: {
    minHeight: 50,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
    overflow: 'hidden',
  },
  sealButtonText: {
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '700',
  },
  bottomBarHint: {
    fontFamily: fonts.body,
    fontSize: 11,
    textAlign: 'center',
    paddingBottom: spacing.x1,
  },
  toastWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 118,
    alignItems: 'center',
    zIndex: 40,
  },
  toast: {
    maxWidth: '86%',
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: spacing.x4,
    paddingVertical: spacing.x2,
  },
  toastText: {
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  drawerOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    zIndex: 20,
    justifyContent: 'flex-end',
  },
  drawerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(10,6,3,0.5)',
  },
  drawerSheet: {
    maxHeight: '86%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    overflow: 'hidden',
  },
  drawerContent: {
    paddingHorizontal: spacing.x5,
    paddingTop: spacing.x2,
    paddingBottom: spacing.x4,
    gap: spacing.x3,
  },
  drawerHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.border.subtle,
    alignSelf: 'center',
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  drawerTitle: {
    fontFamily: fonts.display,
    fontSize: 17,
    fontWeight: '700',
  },
  drawerClose: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.surface.nested,
  },
  stickerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.x2,
  },
  stickerLabel: {
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
  },
  stickerChip: {
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'transparent',
    paddingHorizontal: spacing.x3,
    paddingVertical: 6,
  },
  stickerChipText: {
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
  },
  chargeBar: {
    gap: 6,
  },
  chargeTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: theme.surface.nested,
    overflow: 'hidden',
  },
  chargeFill: {
    height: '100%',
    borderRadius: 3,
  },
  chargeHint: {
    fontFamily: fonts.body,
    fontSize: 11,
    textAlign: 'center',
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
    paddingTop: spacing.x3,
    gap: spacing.x2,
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
