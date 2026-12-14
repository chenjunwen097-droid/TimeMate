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
import { CapsuleCardArt } from '@/components/emotion/CapsuleCardArt';
import { CapsuleUnsealSheet } from '@/components/emotion/CapsuleUnsealSheet';
import { CtaTopHighlight } from '@/components/ui/CtaTopHighlight';
import {
  capsuleArchiveGroups,
  capsuleFromMemory,
  capsuleIsArchived,
  capsuleStateFor,
  capsuleStateLabel,
  createWelcomeCapsule,
  partitionCapsules,
  type CapsuleEntry,
} from '@/components/emotion/capsule';
import {
  composerBottomPadding,
  manualKeyboardPadding,
  useKeyboardMetrics,
} from '@/components/keyboardOverlap';
import { BreathingFeatheredAsset } from '@/components/ui/BreathingFeatheredAsset';
import { useVoicePlayback } from '@/messages/useVoicePlayback';
import { createExpoVoiceRecorder } from '@/privateVent/recorder';
import { usePrototype } from '@/prototype/PrototypeContext';
import { createSpeechToTextTransport } from '@/speechToText/transport';
import { fonts, radius, spacing, type ThemeColors } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';
import type { TimeMateTheme } from '@/theme/themeTokens';

const RECORD_HOLD_MS = 60;

// v4-08：弹窗居中用首页同款胶囊资产；v4 fixup B 资产已转透明底，normal 渲染。
const ARTIFACT_CAPSULE_LIGHT = require('../../../assets/home/artifact-capsule-light.png');
const ARTIFACT_CAPSULE_DARK = require('../../../assets/home/artifact-capsule-dark.png');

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
    capsuleVoiceAudio,
    setCapsuleVoiceTranscript,
    setCapsuleResult,
    commonMemories,
    updateCapsuleState,
    commonMemorySyncState,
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
  const [voiceStage, setVoiceStage] = useState<'idle' | 'recording' | 'transcribing'>('idle');
  const [voiceArmed, setVoiceArmed] = useState(false);
  const [cancelZone, setCancelZone] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  // ---- 胶囊管理页状态（capsule-mailbox-v7）----
  const [tab, setTab] = useState<'incoming' | 'mine'>('incoming');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selected, setSelected] = useState<CapsuleEntry | null>(null);
  const [openedIds, setOpenedIds] = useState<ReadonlySet<string>>(new Set());
  const [openedAtById, setOpenedAtById] = useState<ReadonlyMap<string, string>>(new Map());
  const [listenedIds, setListenedIds] = useState<ReadonlySet<string>>(new Set());
  const [archivedIds, setArchivedIds] = useState<ReadonlySet<string>>(new Set());
  const [yearbookOpen, setYearbookOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [dollBusy, setDollBusy] = useState(false);
  const [loadedEntryUri, setLoadedEntryUri] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast || process.env.JEST_WORKER_ID) return undefined;
    const timer = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(timer);
  }, [toast]);

  const entries = useMemo<CapsuleEntry[]>(
    () =>
      commonMemories
        .filter((entry) => entry.kind === 'capsule')
        .map((entry) => {
          const capsule = capsuleFromMemory(entry, auth?.user?.id ?? 'demo-me');
          return {
            ...capsule,
            opened: capsule.opened || openedIds.has(capsule.id),
            openedAt: openedAtById.get(capsule.id) ?? capsule.openedAt ?? null,
            listened: capsule.listened || listenedIds.has(capsule.id),
            archived: capsule.archived || archivedIds.has(capsule.id),
          };
        }),
    [commonMemories, openedIds, openedAtById, listenedIds, archivedIds, auth?.user?.id],
  );
  const [nowMs] = useState(() => Date.now());
  const parts = useMemo(() => partitionCapsules(entries, nowMs), [entries, nowMs]);
  const archiveGroups = useMemo(
    () => capsuleArchiveGroups(parts.archived),
    [parts.archived],
  );
  // 空态：访客且 TA 寄来的全空（含年轮册）时放 1 枚欢迎胶囊，可完整
  // 体验拆封；登录全空只留无框轻文案。访客态零后端请求口径不变。
  const isGuest = !auth || auth.guestMode || !auth.user;
  const welcomeEntry = useMemo<CapsuleEntry | null>(() => {
    if (parts.incoming.length !== 0 || parts.archived.length !== 0 || !isGuest) {
      return null;
    }
    const welcome = createWelcomeCapsule(nowMs);
    return {
      ...welcome,
      opened: openedIds.has(welcome.id),
      openedAt: openedAtById.get(welcome.id) ?? null,
      archived: archivedIds.has(welcome.id),
    };
  }, [parts.incoming.length, parts.archived.length, isGuest, nowMs, openedIds, openedAtById, archivedIds]);
  const incomingItems = welcomeEntry ? [welcomeEntry] : parts.incoming;
  const currentUserId = auth?.user?.id ?? null;

  // 点卡即详情（取消推近两段）：未拆走拆封、已拆看转写听语音；
  // 拆播分离——打开浮层不自动外放，播放仍需再点。
  const openEntry = useCallback(
    (entry: CapsuleEntry) => {
      setOpenedIds((current) => new Set(current).add(entry.id));
    setOpenedAtById((current) =>
      current.has(entry.id) ? current : new Map(current).set(entry.id, new Date().toISOString()),
    );
      setSelected(entry);
      // B8: persist opened for partner capsules (demo/guest stays local).
      // Capsule secrecy: body/voice URL only arrive with the unseal
      // response, so merge them into the sheet when they land.
      if (entry.sender === 'partner' && !entry.demo && currentUserId) {
        const memory = commonMemories.find((item) => item.id === entry.id);
        if (memory) {
          void updateCapsuleState(memory, { opened: true }).then((revealed) => {
            if (!revealed) return;
            const mapped = capsuleFromMemory(revealed, currentUserId);
            setSelected((current) =>
              current && current.id === entry.id
                ? { ...mapped, opened: true }
                : current,
            );
          });
        }
      }
    },
    [currentUserId, commonMemories, updateCapsuleState],
  );

  const archiveEntry = useCallback(
    (entry: CapsuleEntry) => {
      setArchivedIds((current) => new Set(current).add(entry.id));
      if (entry.sender === 'partner' && !entry.demo && auth?.user) {
        const memory = commonMemories.find((item) => item.id === entry.id);
        if (memory) void updateCapsuleState(memory, { archived: true });
      }
      setSelected(null);
      setYearbookOpen(true);
      showToast('已收进年轮册');
    },
    [showToast, auth?.user, commonMemories, updateCapsuleState],
  );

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
    if (voiceStatus.playing && loadedEntryUri === selected.audioUri) {
      voicePlayer.pause();
      return;
    }
    if (loadedEntryUri !== selected.audioUri || voiceStatus.didJustFinish) {
      voicePlayer.replace(selected.audioUri);
      setLoadedEntryUri(selected.audioUri);
    }
    voicePlayer.play();
    setListenedIds((current) => new Set(current).add(selected.id));
    setSelected(null);
    showToast('正在手机上播放');
  }, [selected, voiceStatus.playing, voiceStatus.didJustFinish, loadedEntryUri, voicePlayer, showToast]);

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
    setVoiceStage('recording');
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      if (!recordingRef.current || !startedAtRef.current) return;
      const status = recorder.getStatus?.();
      const elapsed = status?.duration_ms ?? Date.now() - startedAtRef.current;
      setRecordingSeconds(Math.max(0, Math.floor(elapsed / 1000)));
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


  // 胶囊卡片：左只留发光胶囊体（统一尺寸），日期时间+状态标签+演示标记
  // 整个模块一起放框右侧、垂直居中，不外露时长数字（时长只在详情）。我寄出的多一行正文预览，
  // 对方拆开后转余烬弱回执，不显示拆开时间。
  const renderCard = (entry: CapsuleEntry, index: number) => {
    const statusLabel =
      entry.sender === 'me'
        ? entry.opened || entry.archived
          ? '已拆封'
          : '已寄出'
        : capsuleStateLabel(capsuleStateFor(entry, nowMs));
    const cardStyle = [
      styles.card,
      {
        backgroundColor: isDark ? 'rgba(38,28,19,0.66)' : 'rgba(255,251,244,0.86)',
        borderColor: theme.border.subtle,
      },
    ];
    const copy = (
      <>
        <CapsuleCardArt entry={entry} isDark={isDark} nowMs={nowMs} delayMs={(index % 4) * 650} />
        {entry.sender === 'me' ? (
          <View style={styles.cardCopy}>
            <Text numberOfLines={2} style={[styles.cardBody, { color: theme.text.primary }]}>
              {entry.body}
            </Text>
          </View>
        ) : null}
        <View testID="capsule-meta-block" style={styles.cardMeta}>
          <Text
            testID="capsule-date-label"
            style={[styles.cardDate, { color: theme.text.primary }]}
          >
            {entry.dateLabel}
          </Text>
          <View style={styles.cardChipRow}>
            <View style={[styles.cardChip, { borderColor: theme.accent.outlineBtnBorder }]}>
              <Text style={[styles.cardChipText, { color: theme.text.secondary }]}>
                {statusLabel}
              </Text>
            </View>
            {entry.demo ? (
              <Text style={[styles.cardDemo, { color: theme.text.secondary }]}>
                {entry.id === 'capsule-welcome-demo' ? '欢迎胶囊' : '演示胶囊'}
              </Text>
            ) : null}
          </View>
        </View>
      </>
    );
    if (entry.sender === 'me') {
      return (
        <View
          key={entry.id}
          testID={`capsule-card-${entry.id}`}
          accessibilityLabel={`我寄出的胶囊，${entry.dateLabel}，${statusLabel}`}
          style={cardStyle}
        >
          {copy}
        </View>
      );
    }
    return (
      <Pressable
        key={entry.id}
        testID={`capsule-card-${entry.id}`}
        accessibilityRole="button"
        accessibilityLabel={`${entry.senderName}的情感胶囊，${entry.dateLabel}，${statusLabel}`}
        accessibilityHint={entry.opened ? '点按打开详情' : '点按拆开这枚胶囊'}
        onPress={() => openEntry(entry)}
        style={({ pressed }) => [...cardStyle, pressed && styles.cardPressed]}
      >
        {copy}
      </Pressable>
    );
  };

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
          <View style={styles.page}>
            <View style={styles.header}>
              <PageHeader title="情感胶囊" subtitle="每一枚心事，都值得亲手拆开" />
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
                    TA 寄来的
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
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              style={styles.list}
              contentContainerStyle={styles.listContent}
            >
              {tab === 'incoming' ? (
                <>
                  {parts.incoming.length === 0 && parts.archived.length === 0 ? (
                    <Text style={[styles.emptyNote, { color: theme.text.secondary }]}>
                      还没有收到胶囊，TA 的心事会在这里安安静静地等你
                    </Text>
                  ) : null}
                  {incomingItems.map((entry, index) => renderCard(entry, index))}
                  {parts.archived.length > 0 ? (
                    <>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`年轮册，共 ${parts.archived.length} 枚`}
                        onPress={() => setYearbookOpen((prev) => !prev)}
                        style={styles.yearbookEntry}
                      >
                        <Ionicons name="book-outline" size={15} color={theme.text.accent} />
                        <Text style={[styles.yearbookText, { color: theme.text.accent }]}>
                          {`年轮册 · ${parts.archived.length} 枚 ${yearbookOpen ? '▾' : '›'}`}
                        </Text>
                      </Pressable>
                      {yearbookOpen
                        ? archiveGroups.map((group) => (
                            <View key={group.key} style={styles.yearbookGroup}>
                              <Text
                                style={[styles.yearbookMonth, { color: theme.text.secondary }]}
                              >
                                {group.label}
                              </Text>
                              {group.items.map((entry, index) => renderCard(entry, index))}
                            </View>
                          ))
                        : null}
                    </>
                  ) : null}
                </>
              ) : parts.mine.length === 0 ? (
                <Text style={[styles.emptyNote, { color: theme.text.secondary }]}>
                  你还没有寄出胶囊，寄出第一枚吧
                </Text>
              ) : (
                parts.mine.map((entry, index) => renderCard(entry, index))
              )}
            </ScrollView>
          </View>

          <View
            style={[
              styles.bottomBar,
              { paddingBottom: composerBottomPadding(insets.bottom) },
            ]}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="寄一枚情感胶囊"
              onPress={() => {
                // 访客/未配对寄不出真胶囊，录音前拦截，不假寄出存本机。
                if (auth && (!auth.user || commonMemorySyncState === 'fixture')) {
                  showToast(
                    auth.user
                      ? '配对后才能寄出情感胶囊，去「我的」邀请伴侣吧'
                      : '登录并配对后才能寄出情感胶囊，先去「我的」登录吧',
                  );
                  return;
                }
                setDrawerOpen(true);
              }}
              style={({ pressed }) => [
                styles.sealButton,
                { backgroundColor: theme.accent.cta[1] },
                theme.shadow.ctaBloom,
                pressed && styles.capsuleCtaPressed,
              ]}
            >
              <LinearGradient
                colors={theme.accent.cta}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={[StyleSheet.absoluteFill, { borderRadius: radius.pill }]}
              />
              <CtaTopHighlight />
              <Text style={[styles.sealButtonText, { color: theme.text.onCta }]}>
                寄一枚情感胶囊
              </Text>
            </Pressable>
          </View>

          {drawerOpen ? (
            <View style={styles.modalOverlay}>
              <Pressable
                accessibilityLabel="关闭录音抽屉"
                onPress={closeDrawer}
                style={StyleSheet.absoluteFill}
              >
                <View testID="capsule-modal-backdrop" style={styles.modalBackdrop} />
              </Pressable>
              <View
                testID="capsule-modal"
                style={[
                  styles.modalSheet,
                  {
                    // 偏离规格 0.96 → 不透明同色：截图验收证实 0.96 仍透出
                    // 底层高对比标题鬼影，不透明才彻底不透字（遮罩仍 0.45）。
                    backgroundColor: isDark
                      ? 'rgb(34,24,16)'
                      : 'rgb(255,249,242)',
                    borderColor: theme.border.subtle,
                  },
                  keyboardMetrics.visible && styles.modalSheetKeyboard,
                ]}
              >
                <View style={styles.modalHeader}>
                  <Text style={[styles.modalTitle, { color: theme.text.primary }]}>
                    封存一枚新胶囊
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="关闭录音抽屉"
                    onPress={closeDrawer}
                    style={styles.modalClose}
                  >
                    <Ionicons name="close" size={18} color={theme.text.secondary} />
                  </Pressable>
                </View>

                {!keyboardMetrics.visible ? (
                  <View style={styles.modalIcon}>
                    <BreathingFeatheredAsset
                      accessibilityLabel="情感胶囊图标"
                      source={isDark ? ARTIFACT_CAPSULE_DARK : ARTIFACT_CAPSULE_LIGHT}
                      size={120}
                      resizeMode="contain"
                      blendMode="normal"
                      glowColor="#FFC270"
                      glowOpacity={
                        voiceArmed || voiceStage === 'recording'
                          ? 0.48
                          : voiceStage === 'transcribing'
                            ? 0.4
                            : capsuleVoiceReady
                              ? 0.58
                              : 0.22
                      }
                      breathing
                    />
                  </View>
                ) : null}

                {voiceError ? (
                  <Text accessibilityRole="alert" style={styles.voiceError}>
                    {voiceError}
                  </Text>
                ) : (
                  <Text style={[styles.modalStatus, { color: theme.text.secondary }]}>
                    {voiceStage === 'recording'
                      ? cancelZone
                        ? '松开取消本次录音'
                        : `正在录音 ${recordingSeconds} 秒，松开保存并转写`
                      : voiceStage === 'transcribing'
                        ? '正在整理声音与文字…'
                        : capsuleVoiceReady
                          ? '语音已转成文字'
                          : '先录一段语音给我'}
                  </Text>
                )}

                <View style={styles.inputWrap}>
                  <TextInput
                    accessibilityLabel="情感胶囊输入"
                    editable={capsuleVoiceReady && voiceStage === 'idle'}
                    multiline
                    value={capsuleVoiceReady ? capsuleInput : ''}
                    onChangeText={(next) => {
                      if (!capsuleVoiceReady) return;
                      setCapsuleInput(next);
                    }}
                    placeholder={capsuleVoiceReady ? '确认或微调想放进胶囊的话…' : undefined}
                    placeholderTextColor={themeColors.inkSoft}
                    style={[
                      dynamicShared.input,
                      styles.input,
                      !capsuleVoiceReady && styles.inputLocked,
                    ]}
                  />
                  {!capsuleVoiceReady ? (
                    <View pointerEvents="none" style={styles.inputPlaceholderOverlay}>
                      <Text
                        style={[styles.inputPlaceholderText, { color: themeColors.inkSoft }]}
                      >
                        {'按住下方语音按钮录音并转写后，\n文字会出现在这里'}
                      </Text>
                    </View>
                  ) : null}
                </View>

                <View style={styles.modalActions}>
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

                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ disabled: !canGenerate }}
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
                        backgroundColor: canGenerate ? theme.accent.cta[1] : theme.accent.ctaDisabledBg,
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
                        style={[StyleSheet.absoluteFill, { borderRadius: radius.pill }]}
                      />
                    ) : null}
                    {canGenerate ? (
                      <CtaTopHighlight />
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
                      封存胶囊
                    </Text>
                  </Pressable>
                </View>
              </View>
            </View>
          ) : null}

          {selected ? (
            <CapsuleUnsealSheet
              entry={selected}
              isDark={isDark}
              colors={themeColors}
              theme={theme}
              dollBusy={dollBusy}
              onPlayOnDoll={() => void handlePlayOnDoll()}
              onPlayOnPhone={handlePlayOnPhone}
              onClose={() => setSelected(null)}
              onArchive={
                capsuleIsArchived(selected, nowMs) ? undefined : () => archiveEntry(selected)
              }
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
  page: {
    flex: 1,
  },
  header: {
    paddingHorizontal: spacing.x5,
    paddingTop: spacing.x3,
    gap: spacing.x3,
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: spacing.x5,
    paddingTop: spacing.x4,
    // 底部悬浮按钮避让：最后一张卡不被按钮压住。
    paddingBottom: 116,
    gap: spacing.x3,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x3,
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: spacing.x4,
    paddingVertical: spacing.x3,
    minHeight: 96,
  },
  cardPressed: {
    opacity: 0.88,
    transform: [{ scale: 0.99 }],
  },
  cardCopy: {
    flex: 1,
    gap: spacing.x2,
  },
  cardBody: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 20,
  },
  cardMeta: {
    marginLeft: 'auto',
    alignItems: 'flex-end',
    justifyContent: 'center',
    alignSelf: 'center',
    gap: spacing.x2,
  },
  cardDate: {
    fontFamily: fonts.display,
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'right',
  },
  cardChipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
  },
  cardChip: {
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: spacing.x2,
    paddingVertical: 2,
  },
  cardChipText: {
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '600',
  },
  cardDemo: {
    fontFamily: fonts.body,
    fontSize: 11,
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
  emptyNote: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
    paddingHorizontal: spacing.x4,
    paddingVertical: spacing.x5,
  },
  yearbookEntry: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: spacing.x3,
  },
  yearbookText: {
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '700',
  },
  yearbookGroup: {
    gap: spacing.x3,
  },
  yearbookMonth: {
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
    paddingTop: spacing.x1,
  },
  bottomBar: {
    position: 'absolute',
    left: spacing.x5,
    right: spacing.x5,
    bottom: 0,
    paddingTop: spacing.x2,
  },
  sealButton: {
    minHeight: 54,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    // 投影载体不带 overflow:'hidden'（会裁 ctaBloom）。
  },
  sealButtonText: {
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '700',
  },
  toastWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 104,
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
  modalOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    zIndex: 20,
    justifyContent: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  modalSheet: {
    // v4 fixup B：胶囊图标 88→120dp，高度同步放宽避免挤压。
    height: '52%',
    minHeight: 424,
    marginHorizontal: 16,
    borderRadius: 24,
    borderWidth: 1,
    padding: spacing.x4,
    gap: spacing.x2 + 2,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  modalSheetKeyboard: {
    height: undefined,
    minHeight: 0,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: {
    fontFamily: fonts.display,
    fontSize: 17,
    fontWeight: '700',
  },
  modalClose: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.surface.nested,
  },
  modalIcon: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalStatus: {
    fontFamily: fonts.body,
    fontSize: 12,
    textAlign: 'center',
  },
  voiceError: {
    color: colors.danger,
    fontFamily: fonts.body,
    fontSize: 12,
    textAlign: 'center',
  },
  input: {
    height: 114,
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
  // v4 fixup B 续：未转写占位两行走覆盖层水平+垂直居中，不依赖
  // TextInput placeholder 渲染（RN Web 会吞 paddingTop，实测占位贴顶）；
  // 转写后覆盖层消失，正文恢复左对齐编辑。
  inputWrap: {
    position: 'relative',
  },
  inputPlaceholderOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.x4,
  },
  inputPlaceholderText: {
    opacity: 0.65,
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 23,
    textAlign: 'center',
  },
  modalActions: {
    flexDirection: 'row',
    gap: spacing.x2 + 2,
  },
  capsuleCta: {
    flex: 1,
    minHeight: 50,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
    // v4 fixup（票03遗留）：投影载体不带 overflow:'hidden'（会裁 ctaBloom）。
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
    flex: 1.15,
    minHeight: 50,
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
});
