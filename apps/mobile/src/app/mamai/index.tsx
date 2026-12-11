import { Ionicons } from '@expo/vector-icons';
import { RecordingPresets, useAudioRecorder } from 'expo-audio';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  FlatList,
  type GestureResponderEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Reanimated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  type ConflictAnalysisRecord,
  createMaMaiTransport,
  type MaMaiApiMessage,
} from '@/api/mamai';
import { useAuth } from '@/auth/AuthContext';
import { Screen } from '@/components/AppChrome';
import { BackButton } from '@/components/ui/BackButton';
import { CtaTopHighlight } from '@/components/ui/CtaTopHighlight';
import { composerBottomPadding } from '@/components/keyboardOverlap';
import {
  scheduleAfterTransition,
  useRealtimeKeyboardState,
  useSmartKeyboardListShift,
} from '@/components/keyboardSync';
import { MaMaiAvatar } from '@/components/UserAvatar';
import { useCouple } from '@/couples/CoupleContext';
import { pickDynamicMaMaiPrompts } from '@/mamai/dynamicPrompts';
import { MaMaiPreferencesPanel } from '@/mamai/MaMaiPreferencesPanel';
import { MaMaiPromptCards } from '@/mamai/MaMaiPromptCards';
import {
  MaMaiDraftCardsView,
  MaMaiQuestionGroupView,
  MaMaiTableView,
} from '@/mamai/MaMaiRichBlocks';
import { MessageComposer } from '@/messages/components/MessageComposer';
import type { ComposerPanelMode } from '@/messages/composerStateMachine';
import {
  getCachedMaMaiMessages,
  setCachedMaMaiMessages,
} from '@/messages/messageCache';
import { createExpoVoiceRecorder } from '@/privateVent/recorder';
import type { VoiceRecorder } from '@/privateVent/types';
import { usePrototype } from '@/prototype/PrototypeContext';
import { createSpeechToTextTransport } from '@/speechToText/transport';
import { fonts, spacing, type ThemeColors } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';
import type { TimeMateTheme } from '@/theme/themeTokens';

export function resolveMaMaiVoiceCancel(dy: number): boolean {
  return dy <= -60;
}

export default function MaMaiChatScreen() {
  const { isDark, colors: themeColors, theme } = useTheme();
  const styles = useMemo(
    () => createStyles(themeColors, isDark, theme),
    [themeColors, isDark, theme],
  );
  const insets = useSafeAreaInsets();
  const { height: imeHeight, progress: imeProgress } = useRealtimeKeyboardState();
  const {
    composerShiftStyle,
    listShiftStyle,
    onListLayout,
    onListContentSizeChange,
    reportItemHeight,
  } = useSmartKeyboardListShift(imeHeight, undefined, insets.bottom);
  const { accessToken, request } = useAuth();
  const {
    mamaiMessages,
    sendMaMaiMessage,
    markMaMaiRead,
    transferDraft,
  } = usePrototype();
  const { couple } = useCouple();
  const [view, setView] = useState<'chat' | 'preferences'>('chat');
  const [input, setInput] = useState('');
  const [liveMessages, setLiveMessages] = useState<MaMaiApiMessage[] | null>(() =>
    process.env.JEST_WORKER_ID ? null : getCachedMaMaiMessages(),
  );
  const [serverPrompts, setServerPrompts] = useState<string[] | null>(null);
  const [promptVariant, setPromptVariant] = useState(0);
  const [sendingLive, setSendingLive] = useState(false);
  const [streamingReply, setStreamingReply] = useState<string | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [localDividers, setLocalDividers] = useState<number[]>([]);
  const [analysisByMessageId, setAnalysisByMessageId] = useState<
    Record<string, ConflictAnalysisRecord>
  >({});
  const [analyzingMessageId, setAnalyzingMessageId] = useState<string | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const [composerMode, setComposerMode] = useState<ComposerPanelMode>('none');
  const [composerDismissSignal, setComposerDismissSignal] = useState(0);
  const [recording, setRecording] = useState(false);
  const [recordingDurationMs, setRecordingDurationMs] = useState(0);
  const [recordingMetering, setRecordingMetering] = useState(-45);
  const [transcribing, setTranscribing] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const partnerName = couple?.partner.nickname ?? '伴侣';

  const scrollRef = useRef<{
    scrollToOffset?: (options: { offset: number; animated?: boolean }) => void;
    scrollToEnd: (options?: { animated?: boolean }) => void;
  } | null>(null);
  const listTouchStartRef = useRef<{ x: number; y: number } | null>(null);
  const recordingRef = useRef(false);
  const startedAtRef = useRef<number | null>(null);
  const durationIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [recorderReady, setRecorderReady] = useState(() =>
    Boolean(process.env.JEST_WORKER_ID),
  );
  const [voiceRecorder, setVoiceRecorder] = useState<VoiceRecorder | null>(null);
  useEffect(() => {
    if (process.env.JEST_WORKER_ID) return undefined;
    return scheduleAfterTransition(() => {
      setRecorderReady(true);
    }, 280);
  }, []);
  const speechToTextTransport = useMemo(
    () => createSpeechToTextTransport(request),
    [request],
  );
  const hasLiveSession = Boolean(accessToken);
  const mamaiTransport = useMemo(
    () => (hasLiveSession ? createMaMaiTransport(request, accessToken) : null),
    [accessToken, hasLiveSession, request],
  );

  const dynamicPrompts = useMemo(
    () =>
      pickDynamicMaMaiPrompts({
        hasQuotedMessage: false,
        partnerName,
        serverPrompts,
        variantIndex: promptVariant,
      }),
    [partnerName, promptVariant, serverPrompts],
  );

  useEffect(() => {
    markMaMaiRead();
  }, [markMaMaiRead]);

  useEffect(() => {
    if (!mamaiTransport) return undefined;
    let cancelled = false;
    const load = async () => {
      try {
        const history = await mamaiTransport.loadHistory();
        if (cancelled) return;
        setLiveMessages(history.items);
        setCachedMaMaiMessages(history.items);
        if (history.quick_prompts.length > 0) {
          setServerPrompts(history.quick_prompts);
        }
      } catch {
        // Keep clean empty state if backend history fails transiently.
      }
    };
    if (process.env.JEST_WORKER_ID) {
      void load();
      return () => {
        cancelled = true;
      };
    }
    const cancelSchedule = scheduleAfterTransition(() => {
      void load();
    });
    return () => {
      cancelled = true;
      cancelSchedule();
    };
  }, [mamaiTransport]);

  const clearTimers = useCallback(() => {
    if (durationIntervalRef.current) clearInterval(durationIntervalRef.current);
    durationIntervalRef.current = null;
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const scrollListToBottom = useCallback((animated = false) => {
    if (typeof scrollRef.current?.scrollToOffset === 'function') {
      scrollRef.current.scrollToOffset({ offset: 0, animated });
    } else {
      scrollRef.current?.scrollToEnd({ animated });
    }
  }, []);

  const sendTextMessage = useCallback(
    async (rawText: string, vocalEmotion?: string | null) => {
      const trimmed = rawText.trim();
      if (!trimmed || transcribing || sendingLive) return;

      if (!mamaiTransport) {
        sendMaMaiMessage(trimmed);
        requestAnimationFrame(() => {
          scrollListToBottom(true);
        });
        return;
      }

      setSendingLive(true);
      setLiveError(null);
      setStreamingReply('');
      const optimisticId = `local-mamai-user-${Date.now()}`;
      const optimisticUser: MaMaiApiMessage = {
        id: optimisticId,
        episode_id: 'pending',
        role: 'user',
        content: trimmed,
        quick_prompts: [],
        created_at: new Date().toISOString(),
      };
      setLiveMessages((current) => [...(current ?? []), optimisticUser]);
      requestAnimationFrame(() => {
        scrollListToBottom(true);
      });

      try {
        const result = mamaiTransport.streamMessage
          ? await mamaiTransport.streamMessage(trimmed, {
              vocalEmotion: vocalEmotion ?? null,
              onMeta: ({ user_message }) => {
                setLiveMessages((current) =>
                  (current ?? []).map((item) =>
                    item.id === optimisticId ? user_message : item,
                  ),
                );
              },
              onDelta: (delta) => {
                setStreamingReply((prev) => `${prev ?? ''}${delta}`);
                requestAnimationFrame(() => {
                  scrollListToBottom(true);
                });
              },
            })
          : await mamaiTransport.sendMessage(trimmed, null, vocalEmotion ?? null);

        setLiveMessages((current) => {
          const base = current ?? [];
          const replaced = base.map((item) =>
            item.id === optimisticId ? result.user_message : item,
          );
          const hasUser = replaced.some((item) => item.id === result.user_message.id);
          const withUser = hasUser ? replaced : [...replaced, result.user_message];
          const next = [...withUser, result.assistant_message];
          setCachedMaMaiMessages(next);
          return next;
        });
        if (result.quick_prompts.length > 0) {
          setServerPrompts(result.quick_prompts);
        }
      } catch {
        setLiveMessages((current) =>
          (current ?? []).filter((item) => item.id !== optimisticId),
        );
        setLiveError('麦麦暂时没有连接成功，请稍后重试。');
      } finally {
        setStreamingReply(null);
        setSendingLive(false);
        requestAnimationFrame(() => {
          scrollListToBottom(true);
        });
      }
    },
    [mamaiTransport, scrollListToBottom, sendMaMaiMessage, sendingLive, transcribing],
  );

  const send = useCallback(() => {
    if (!input.trim() || transcribing || sendingLive) return;
    const text = input;
    setInput('');
    void sendTextMessage(text);
  }, [input, sendTextMessage, sendingLive, transcribing]);

  const startNewTopic = useCallback(async () => {
    if (sendingLive) return;
    setPromptVariant((v) => v + 1);
    if (!mamaiTransport) {
      setLocalDividers((current) => [...current, mamaiMessages.length]);
      return;
    }
    setLiveError(null);
    try {
      const response = await mamaiTransport.startNewTopic();
      setLiveMessages((current) => [...(current ?? []), response.divider_message]);
      if (response.quick_prompts.length > 0) {
        setServerPrompts(response.quick_prompts);
      }
      requestAnimationFrame(() => {
        scrollListToBottom(true);
      });
    } catch {
      setLiveError('暂时无法切换新话题，请稍后重试。');
    }
  }, [mamaiMessages.length, mamaiTransport, scrollListToBottom, sendingLive]);

  const handleRequestConflictAnalysis = async (item: MaMaiApiMessage) => {
    if (!mamaiTransport?.requestConflictAnalysis || analyzingMessageId) return;
    setAnalyzingMessageId(item.id);
    setAnalysisError(null);
    try {
      const record = await mamaiTransport.requestConflictAnalysis(
        item.evaluation_id ?? null,
      );
      setAnalysisByMessageId((current) => ({ ...current, [item.id]: record }));
    } catch {
      setAnalysisError('暂时无法梳理双方视角，请稍后再试。');
    } finally {
      setAnalyzingMessageId(null);
    }
  };

  const handleFillInCoupleChat = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    transferDraft(trimmed);
    router.replace('/conversation');
  };

  const startVoice = useCallback(async (): Promise<boolean> => {
    setVoiceError(null);
    if (!voiceRecorder) return false;
    const granted = await voiceRecorder.requestPermission();
    if (!granted) {
      setVoiceError('需要麦克风权限才能发送语音。');
      return false;
    }
    await voiceRecorder.start();
    recordingRef.current = true;
    startedAtRef.current = Date.now();
    setRecording(true);
    setRecordingDurationMs(0);
    setRecordingMetering(-45);
    if (durationIntervalRef.current) clearInterval(durationIntervalRef.current);
    durationIntervalRef.current = setInterval(() => {
      if (!recordingRef.current || !startedAtRef.current) return;
      const status = voiceRecorder.getStatus?.();
      setRecordingDurationMs(status?.duration_ms ?? Date.now() - startedAtRef.current);
      if (typeof status?.metering === 'number') {
        setRecordingMetering(status.metering);
      }
    }, 100);
    return true;
  }, [voiceRecorder]);

  const finishVoice = useCallback(
    async (shouldCancel: boolean) => {
      if (!recordingRef.current) return;
      recordingRef.current = false;
      clearTimers();
      const elapsed = startedAtRef.current
        ? Date.now() - startedAtRef.current
        : recordingDurationMs;
      startedAtRef.current = null;
      setRecording(false);
      setRecordingDurationMs(0);
      setRecordingMetering(-45);

      if (!voiceRecorder) return;
      if (shouldCancel) {
        await voiceRecorder.cancel().catch(() => undefined);
        return;
      }

      let audio;
      try {
        audio = await voiceRecorder.stop();
      } catch {
        setVoiceError('录音没有保存成功，请重试。');
        return;
      }

      const effectiveDurationMs = Math.max(audio.duration_ms, elapsed);
      if (effectiveDurationMs < 1000) {
        await voiceRecorder.discard(audio).catch(() => undefined);
        setVoiceError('说话时间太短。');
        return;
      }

      setTranscribing(true);
      setVoiceError(null);
      try {
        const result = await speechToTextTransport.transcribe(
          { ...audio, duration_ms: effectiveDurationMs },
          () => undefined,
        );
        const text = result.transcript.trim();
        if (text) {
          void sendTextMessage(text, result.vocal_emotion ?? null);
        }
      } catch {
        setVoiceError('语音没有识别成功，请重试。');
      } finally {
        await voiceRecorder.discard(audio).catch(() => undefined);
        setTranscribing(false);
      }
    },
    [
      clearTimers,
      recordingDurationMs,
      sendTextMessage,
      speechToTextTransport,
      voiceRecorder,
    ],
  );

  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (composerMode !== 'none') {
        setComposerDismissSignal((n) => n + 1);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [composerMode]);

  const handleListTouchStart = useCallback((event: GestureResponderEvent) => {
    const { pageX, pageY } = event.nativeEvent;
    listTouchStartRef.current = { x: pageX, y: pageY };
  }, []);

  const handleListTouchEnd = useCallback(
    (event: GestureResponderEvent) => {
      const start = listTouchStartRef.current;
      listTouchStartRef.current = null;
      if (!start || composerMode === 'none') return;
      const { pageX, pageY } = event.nativeEvent;
      if (Math.hypot(pageX - start.x, pageY - start.y) < 10) {
        setComposerDismissSignal((n) => n + 1);
      }
    },
    [composerMode],
  );

  const handleListScrollBeginDrag = useCallback(() => {
    if (composerMode === 'keyboard') {
      setComposerDismissSignal((n) => n + 1);
    }
  }, [composerMode]);

  const showPromptCards =
    liveMessages !== null
      ? liveMessages.length === 0 ||
        liveMessages[liveMessages.length - 1]?.role === 'divider'
      : localDividers[localDividers.length - 1] === mamaiMessages.length ||
        mamaiMessages.length <= 3;

  type MaMaiListItem =
    | { kind: 'live'; key: string; message: MaMaiApiMessage }
    | {
        kind: 'local';
        key: string;
        message: (typeof mamaiMessages)[number];
        showDividerAfter: boolean;
      };

  const mamaiListItems = useMemo<MaMaiListItem[]>(() => {
    if (liveMessages !== null) {
      return [...liveMessages]
        .reverse()
        .map((message) => ({ kind: 'live' as const, key: message.id, message }));
    }
    return [...mamaiMessages]
      .reverse()
      .map((message, revIndex) => {
        const origIndex = mamaiMessages.length - 1 - revIndex;
        return {
          kind: 'local' as const,
          key: message.id,
          message,
          showDividerAfter: localDividers.includes(origIndex + 1),
        };
      });
  }, [liveMessages, localDividers, mamaiMessages]);
  const isMaMaiInverted = mamaiListItems.length > 0;

  return (
    <Screen scroll={false} padded={false} bottomInset={false} silkBackdrop>
      {recorderReady ? (
        <DeferredMaMaiRecorderMount onRecorder={setVoiceRecorder} />
      ) : null}
      <View style={styles.flex}>
        <View style={styles.topChrome}>
          <View style={styles.header}>
          {/* P5：返回按钮收敛为共享 BackButton（38×38 L1 静谧玻璃）。 */}
          <BackButton onPress={() => router.back()} />
          <View style={styles.identity}>
            <View style={styles.mamaiAvatar}>
              <MaMaiAvatar size={40} />
              <View style={styles.onlineDot} />
            </View>
            <View>
              <Text style={styles.name}>麦麦</Text>
              <Text style={styles.meta}>你的私密关系助手</Text>
            </View>
          </View>
          <View style={styles.headerRight}>
            {view === 'chat' ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="开始新话题"
                onPress={() => void startNewTopic()}
                style={({ pressed }) => [styles.headerPill, pressed && styles.pressed]}
              >
                <Ionicons name="refresh-outline" size={14} color={themeColors.amberAccentText} />
                <Text style={styles.headerPillText}>新话题</Text>
              </Pressable>
            ) : null}
            {mamaiTransport ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="偏好设置"
                accessibilityState={{ selected: view === 'preferences' }}
                onPress={() =>
                  setView((current) =>
                    current === 'preferences' ? 'chat' : 'preferences',
                  )
                }
                style={({ pressed }) => [
                  styles.headerPill,
                  view === 'preferences' && styles.headerPillActive,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons
                  name={view === 'preferences' ? 'chatbubble-outline' : 'shield-checkmark-outline'}
                  size={14}
                  color={view === 'preferences' ? themeColors.amberOn : themeColors.amberAccentText}
                />
                <Text
                  style={[
                    styles.headerPillText,
                    view === 'preferences' && styles.headerPillTextActive,
                  ]}
                >
                  {view === 'preferences' ? '回对话' : '守护与偏好'}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        <View style={styles.privateBanner}>
          <Ionicons name="lock-closed-outline" size={14} color={theme.text.accent} />
          <Text style={styles.privateText}>
            这段聊天只对你自己可见，不会自动通知{partnerName}
          </Text>
        </View>
        </View>

        {view === 'preferences' && mamaiTransport ? (
          <ScrollView
            style={styles.flex}
            contentContainerStyle={styles.preferencesContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <MaMaiPreferencesPanel transport={mamaiTransport} active />
          </ScrollView>
        ) : (
          <View style={[styles.flex, styles.rigidBody]}>
            <Reanimated.View style={[styles.flex, listShiftStyle]}>
            <FlatList
              testID="mamai-chat-list"
              ref={(node) => {
                scrollRef.current = node as unknown as {
                  scrollToOffset?: (options: {
                    offset: number;
                    animated?: boolean;
                  }) => void;
                  scrollToEnd: (options?: { animated?: boolean }) => void;
                } | null;
              }}
              style={styles.flex}
              data={mamaiListItems}
              inverted={isMaMaiInverted}
              keyExtractor={(item) => item.key}
              initialNumToRender={10}
              maxToRenderPerBatch={6}
              windowSize={5}
              onLayout={onListLayout}
              onContentSizeChange={onListContentSizeChange}
              onTouchStart={handleListTouchStart}
              onTouchEnd={handleListTouchEnd}
              onScrollBeginDrag={handleListScrollBeginDrag}
              keyboardDismissMode="on-drag"
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={[
                styles.messages,
                isMaMaiInverted && styles.invertedMessages,
              ]}
              showsVerticalScrollIndicator={false}
              ListHeaderComponent={
                <>
                  {streamingReply !== null ? (
                    <View style={styles.mamaiBlock}>
                      <View style={styles.mamaiSenderRow}>
                        <MaMaiAvatar size={18} />
                        <Text style={styles.mamaiSenderName}>麦麦</Text>
                      </View>
                      <View style={[styles.bubble, styles.mamaiBubble]}>
                        {streamingReply ? (
                          <Text style={styles.messageText}>{streamingReply}</Text>
                        ) : (
                          <ActivityIndicator size="small" color={themeColors.amberAccentText} />
                        )}
                      </View>
                    </View>
                  ) : null}
                  {showPromptCards ? (
                    <MaMaiPromptCards
                      prompts={dynamicPrompts}
                      onSelectPrompt={(suggestion) => {
                        setComposerDismissSignal((n) => n + 1);
                        void sendTextMessage(suggestion);
                      }}
                      onRefreshPrompts={() => setPromptVariant((v) => v + 1)}
                    />
                  ) : null}
                </>
              }
              ListFooterComponent={
                <>
                  {liveMessages !== null && liveMessages.length === 0 ? (
                    <View style={styles.openerCard}>
                      <Text style={styles.openerText}>
                        {'这里是只属于你的深夜暖灯角落\n无论只是想吐槽，还是想理清楚心事，随时开口'}
                      </Text>
                    </View>
                  ) : null}
                  <Text style={styles.dayLabel}>今天</Text>
                </>
              }
              renderItem={({ item }) => {
                if (item.kind === 'local') {
                  const message = item.message;
                  const mine = message.author === 'me';
                  return (
                    <View
                      onLayout={(e) =>
                        reportItemHeight(item.key, e.nativeEvent.layout.height)
                      }
                    >
                      {!mine ? (
                        <View style={styles.mamaiBlock}>
                          <View style={styles.mamaiSenderRow}>
                            <MaMaiAvatar size={18} />
                            <Text style={styles.mamaiSenderName}>麦麦</Text>
                          </View>
                          <View style={[styles.bubble, styles.mamaiBubble]}>
                            <Text style={styles.messageText}>{message.text}</Text>
                          </View>
                        </View>
                      ) : (
                        <View style={[styles.messageRow, styles.messageRowMine]}>
                          <View style={[styles.bubble, styles.myBubble]}>
                            <Text style={[styles.messageText, styles.myMessageText]}>
                              {message.text}
                            </Text>
                          </View>
                        </View>
                      )}
                      {item.showDividerAfter ? (
                        <View style={styles.dividerRow}>
                          <View style={styles.dividerLine} />
                          <Text style={styles.dividerText}>开始新话题</Text>
                          <View style={styles.dividerLine} />
                        </View>
                      ) : null}
                    </View>
                  );
                }

                const message = item.message;
                if (message.role === 'divider') {
                  return (
                    <View style={styles.dividerRow}>
                      <View style={styles.dividerLine} />
                      <Text style={styles.dividerText}>
                        {message.content || '开始新话题'}
                      </Text>
                      <View style={styles.dividerLine} />
                    </View>
                  );
                }

                if (message.role === 'system_card') {
                  const isStateCard = message.card_type === 'relationship_state';
                  const analysisRecord = analysisByMessageId[message.id];
                  return (
                    <View style={styles.systemCard}>
                      <View style={styles.systemCardHead}>
                        <Ionicons
                          name={isStateCard ? 'pulse-outline' : 'heart-outline'}
                          size={15}
                          color={themeColors.amberAccentText}
                        />
                        <Text style={styles.systemCardTitle}>
                          {isStateCard ? '关系沟通状态卡片' : '安全支持提示'}
                        </Text>
                      </View>
                      <Text style={styles.messageText}>{message.content}</Text>
                      {isStateCard &&
                      mamaiTransport?.requestConflictAnalysis &&
                      !analysisRecord ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="请麦麦帮我梳理"
                          disabled={analyzingMessageId === message.id}
                          onPress={() => void handleRequestConflictAnalysis(message)}
                          style={styles.fillComposerButton}
                        >
                          {analyzingMessageId === message.id ? (
                            <ActivityIndicator size="small" color={themeColors.amberOn} />
                          ) : (
                            <Text style={styles.fillComposerText}>请麦麦帮我梳理</Text>
                          )}
                        </Pressable>
                      ) : null}
                      {analysisError ? (
                        <Text style={styles.voiceError}>{analysisError}</Text>
                      ) : null}
                      {analysisRecord ? (
                        <View style={styles.analysisBox}>
                          {!analysisRecord.sufficient_evidence ||
                          !analysisRecord.analysis ? (
                            <Text style={styles.draftCalloutText}>
                              {analysisRecord.evidence_gap_reason ??
                                '当前对话证据尚不足以生成双方视角梳理。'}
                            </Text>
                          ) : (
                            <>
                              <Text style={styles.analysisSummary}>
                                {analysisRecord.analysis.summary}
                              </Text>
                              <Text style={styles.analysisDetail}>
                                你这边：
                                {
                                  analysisRecord.analysis.requester_perspective
                                    .underlying_need
                                }
                              </Text>
                              <Text style={styles.analysisDetail}>
                                {partnerName}那边：
                                {
                                  analysisRecord.analysis.partner_perspective
                                    .underlying_need
                                }
                              </Text>
                              {analysisRecord.analysis.recommendations.map((rec) => (
                                <View key={rec} style={styles.draftCallout}>
                                  <Text style={styles.draftCalloutText}>
                                    参考表达：「{rec}」
                                  </Text>
                                  <Pressable
                                    accessibilityRole="button"
                                    accessibilityLabel="填入聊天输入框"
                                    onPress={() => handleFillInCoupleChat(rec)}
                                    style={[
                                      styles.fillComposerButton,
                                      {
                                        backgroundColor: 'transparent',
                                        paddingHorizontal: 0,
                                        paddingVertical: 0,
                                      },
                                    ]}
                                  >
                                    <LinearGradient
                                      colors={theme.accent.cta}
                                      start={{ x: 0, y: 0 }}
                                      end={{ x: 1, y: 0 }}
                                      style={styles.fillComposerGradient}
                                    >
                                      <CtaTopHighlight inset={8} />
                                      <Text style={styles.fillComposerText}>
                                        填入聊天输入框
                                      </Text>
                                    </LinearGradient>
                                  </Pressable>
                                </View>
                              ))}
                            </>
                          )}
                        </View>
                      ) : null}
                    </View>
                  );
                }

                const mine = message.role === 'user';
                if (mine) {
                  return (
                    <View
                      onLayout={(e) =>
                        reportItemHeight(item.key, e.nativeEvent.layout.height)
                      }
                      style={[styles.messageRow, styles.messageRowMine]}
                    >
                      <View style={[styles.bubble, styles.myBubble]}>
                        <Text style={[styles.messageText, styles.myMessageText]}>
                          {message.content}
                        </Text>
                      </View>
                    </View>
                  );
                }
                return (
                  <View
                    onLayout={(e) =>
                      reportItemHeight(item.key, e.nativeEvent.layout.height)
                    }
                    style={styles.mamaiBlock}
                  >
                    <View style={styles.mamaiSenderRow}>
                      <MaMaiAvatar size={18} />
                      <Text style={styles.mamaiSenderName}>麦麦</Text>
                    </View>
                    <View
                      style={[
                        styles.bubble,
                        styles.mamaiBubble,
                        message.draft_cards && message.draft_cards.length > 0
                          ? styles.draftGroupBubble
                          : null,
                      ]}
                    >
                      <Text style={styles.messageText}>
                        {message.content}
                      </Text>
                      {message.table ? (
                        <MaMaiTableView table={message.table} />
                      ) : null}
                      {message.questions && message.questions.length > 0 ? (
                        <MaMaiQuestionGroupView
                          questions={message.questions}
                          disabled={sendingLive}
                          onSubmitAnswers={(answerText) => void sendTextMessage(answerText)}
                        />
                      ) : null}
                      {message.draft_cards && message.draft_cards.length > 0 ? (
                        <MaMaiDraftCardsView
                          draftCards={message.draft_cards}
                          onFill={handleFillInCoupleChat}
                        />
                      ) : message.suggested_draft ? (
                        <View style={styles.draftCallout}>
                          <Text style={styles.draftCalloutText}>
                            参考表达：「{message.suggested_draft}」
                          </Text>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="填入聊天输入框"
                            onPress={() =>
                              message.suggested_draft &&
                              handleFillInCoupleChat(message.suggested_draft)
                            }
                            style={[
                              styles.fillComposerButton,
                              {
                                backgroundColor: 'transparent',
                                paddingHorizontal: 0,
                                paddingVertical: 0,
                              },
                            ]}
                          >
                            <LinearGradient
                              colors={theme.accent.cta}
                              start={{ x: 0, y: 0 }}
                              end={{ x: 1, y: 0 }}
                              style={styles.fillComposerGradient}
                            >
                              <CtaTopHighlight inset={8} />
                              <Ionicons
                                name="return-down-back-outline"
                                size={14}
                                color={theme.text.onCta}
                              />
                              <Text style={styles.fillComposerText}>
                                填入聊天输入框
                              </Text>
                            </LinearGradient>
                          </Pressable>
                        </View>
                      ) : null}
                    </View>
                  </View>
                );
              }}
            />
            </Reanimated.View>

            <Reanimated.View
              testID="mamai-composer-dock"
              style={[
                styles.composerDock,
                composerShiftStyle,
                {
                  paddingBottom: composerBottomPadding(insets.bottom),
                },
              ]}
            >
              {voiceError || liveError ? (
                <Text accessibilityRole="alert" style={styles.voiceError}>
                  {voiceError || liveError}
                </Text>
              ) : null}

              <MessageComposer
                value={input}
                onChangeText={setInput}
                onSend={send}
                onVoiceStart={startVoice}
                onVoiceRelease={() => void finishVoice(false)}
                onVoiceCancel={() => void finishVoice(true)}
                recording={recording}
                recordingDurationMs={recordingDurationMs}
                recordingMetering={recordingMetering}
                uploading={transcribing || sendingLive}
                capabilities={{ voice: true, emoji: false, toolbar: false }}
                voiceGestureMode="two_zone"
                placeholder="和麦麦说说..."
                inputAccessibilityLabel="麦麦聊天输入"
                sendAccessibilityLabel="发送给麦麦"
                externalImeHeight={imeHeight}
                externalImeProgress={imeProgress}
                dismissSignal={composerDismissSignal}
                onModeChange={setComposerMode}
              />
            </Reanimated.View>
          </View>
        )}
      </View>
    </Screen>
  );
}

function DeferredMaMaiRecorderMount({
  onRecorder,
}: {
  onRecorder: (recorder: VoiceRecorder) => void;
}) {
  const audioRecorder = useAudioRecorder({
    ...RecordingPresets.HIGH_QUALITY,
    isMeteringEnabled: true,
  });
  const voiceRecorder = useMemo(
    () => createExpoVoiceRecorder(audioRecorder),
    [audioRecorder],
  );
  useEffect(() => {
    onRecorder(voiceRecorder);
  }, [onRecorder, voiceRecorder]);
  return null;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

const createStyles = (colors: ThemeColors, isDark: boolean, theme: TimeMateTheme) =>
  StyleSheet.create({
    flex: { flex: 1 },
    topChrome: {
      zIndex: 10,
      backgroundColor: 'transparent',
    },
    rigidBody: {
      zIndex: 2,
      backgroundColor: 'transparent',
    },
  header: {
    minHeight: 66,
    paddingHorizontal: spacing.x4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.x2,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
  },
  headerPill: {
    // P4：顶部双按钮改紧凑 L1 玻璃胶囊：高 32dp、全圆角、零角落亮斑。
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    height: 32,
    paddingHorizontal: spacing.x2,
    borderRadius: 999,
    backgroundColor: theme.surface.l1,
    borderWidth: 1,
    borderColor: theme.border.subtle,
  },
  headerPillActive: {
    backgroundColor: colors.amber,
    borderColor: colors.amber,
  },
  headerPillText: {
    color: theme.text.accent,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '600',
  },
  headerPillTextActive: {
    color: colors.amberOn,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
    marginVertical: spacing.x1,
  },
  dividerLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: theme.border.subtle,
  },
  dividerText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
  },
  identity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
    flex: 1,
  },
  mamaiAvatar: {
    width: 40,
    height: 40,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  onlineDot: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: theme.semantic.activeText,
    borderWidth: 2,
    borderColor: theme.bg.baseGradient[0],
  },
  name: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 15,
    fontWeight: '700',
  },
  meta: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
  },
  privateBanner: {
    // P4：隐私声明横幅归入 L1 静谧条：均匀玻璃底 + 细边，无高亮光团。
    minHeight: 38,
    marginHorizontal: spacing.x4,
    borderRadius: 12,
    paddingHorizontal: spacing.x3,
    backgroundColor: theme.surface.l1,
    borderWidth: 1,
    borderColor: theme.border.subtle,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
  },
  privateText: {
    color: theme.text.accent,
    fontFamily: fonts.body,
    fontSize: 11,
  },
  preferencesContent: {
    padding: spacing.x4,
    gap: spacing.x3,
  },
  messages: {
    padding: spacing.x4,
    gap: spacing.x4,
    paddingBottom: spacing.x6,
  },
  invertedMessages: {
    flexGrow: 1,
    justifyContent: 'flex-end',
  },
  openerCard: {
    padding: spacing.x4,
    borderRadius: 16,
    backgroundColor: theme.surface.l1,
    borderWidth: 1,
    borderColor: theme.border.subtle,
  },
  openerText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 20,
  },
  dayLabel: {
    alignSelf: 'center',
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
  },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.x2,
  },
  messageRowMine: {
    justifyContent: 'flex-end',
  },
  smallAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mamaiBlock: {
    alignItems: 'flex-start',
    gap: 5,
  },
  mamaiSenderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 2,
  },
  mamaiSenderName: {
    color: colors.amberAccentText,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '600',
  },
  bubble: {
    maxWidth: '88%',
    paddingHorizontal: spacing.x3,
    paddingVertical: 10,
    borderRadius: 18,
  },
  mamaiBubble: {
    // P4：麦麦气泡与对方气泡同规：theme.surface.bubbleOther + L1 细边，
    // 无模糊滤镜与角落亮斑。
    backgroundColor: theme.surface.bubbleOther,
    borderWidth: 1,
    borderColor: theme.border.subtle,
    borderBottomLeftRadius: 6,
  },
  // P4：含建议卡片的消息，外层总容器用 theme.surface.l2（见 renderItem
  // 中 draft_cards 的条件样式）。
  draftGroupBubble: {
    backgroundColor: theme.surface.l2,
  },
  myBubble: {
    // P4：我方气泡用 theme.surface.bubbleSelf + 细金边。
    backgroundColor: theme.surface.bubbleSelf,
    borderWidth: 1,
    borderColor: theme.border.bubbleSelf,
    borderBottomRightRadius: 6,
  },
  messageText: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
  },
  myMessageText: {
    // P4：我方气泡文字用 theme.text.primary（浅色为深棕字）。
    color: theme.text.primary,
  },
  time: {
    alignSelf: 'flex-end',
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 9,
  },
  systemCard: {
    padding: spacing.x3,
    borderRadius: 16,
    backgroundColor: theme.surface.l1,
    borderWidth: 1,
    borderColor: theme.border.bubbleSelf,
    gap: spacing.x2,
  },
  systemCardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  systemCardTitle: {
    color: colors.amberAccentText,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
  },
  analysisBox: {
    paddingTop: spacing.x2,
    gap: spacing.x2,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.border.subtle,
  },
  analysisSummary: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 19,
  },
  analysisDetail: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
  },
  draftCallout: {
    // P4：本文件内的建议子卡用 theme.surface.nested，与外层容器拉开层次。
    // 注：draft_cards 的 3 张风格卡在 MaMaiRichBlocks.tsx 内，不在本次范围。
    marginTop: spacing.x2,
    padding: spacing.x3,
    borderRadius: 12,
    backgroundColor: theme.surface.nested,
    borderWidth: 1,
    borderColor: theme.border.subtle,
    gap: spacing.x2,
  },
  draftCalloutText: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
  },
  fillComposerButton: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.x3,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: colors.amber,
  },
  // P4：「填入聊天输入框」用紧凑版主 CTA 琥珀金渐变（theme.accent.cta），
  // 且不带任何外发光投影（无 shadow / elevation / bloom）。
  // 用法：Pressable 保留 fillComposerButton 作外框并把背景与内边距清掉，
  // 内层 LinearGradient 承载渐变与圆角；「请麦麦帮我梳理」按钮仍用
  // 旧的纯色 fillComposerButton，不在此列。
  fillComposerGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.x3,
    paddingVertical: 7,
    borderRadius: 10,
  },
  fillComposerText: {
    color: theme.text.onCta,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '700',
  },
  composerDock: {
    // P5：输入栏贴底融合（spec 85%–92%，取 88%，与私聊页 composerLayer 一致），
    // 上方仅留 0.5px 极细暖色分割线。
    backgroundColor: hexToRgba(theme.bg.baseGradient[1], 0.88),
    borderTopWidth: 0.5,
    borderTopColor: theme.border.subtle,
  },
  voiceError: {
    paddingHorizontal: spacing.x4,
    paddingTop: spacing.x2,
    color: colors.danger,
    fontFamily: fonts.body,
    fontSize: 11,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.72,
  },
});
