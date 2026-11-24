import { Ionicons } from '@expo/vector-icons';
import { RecordingPresets, useAudioRecorder } from 'expo-audio';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  BackHandler,
  Easing,
  FlatList,
  type GestureResponderEvent,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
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
import {
  composerBottomPadding,
  useKeyboardMetrics,
} from '@/components/keyboardOverlap';
import {
  scheduleAfterTransition,
  useRealtimeKeyboardHeight,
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
import {
  getCachedMaMaiMessages,
  setCachedMaMaiMessages,
} from '@/messages/messageCache';
import { createExpoVoiceRecorder } from '@/privateVent/recorder';
import type { VoiceRecorder } from '@/privateVent/types';
import { usePrototype } from '@/prototype/PrototypeContext';
import { createSpeechToTextTransport } from '@/speechToText/transport';
import { colors, fonts, radius, spacing } from '@/theme';

const RECORD_HOLD_MS = 60;

export function resolveMaMaiVoiceCancel(dy: number): boolean {
  return dy <= -60;
}

function gesturePageY(event: GestureResponderEvent): number | null {
  const { pageY, touches } = event.nativeEvent;
  if (typeof pageY === 'number') return pageY;
  const touchY = touches?.[0]?.pageY;
  return typeof touchY === 'number' ? touchY : null;
}

export default function MaMaiChatScreen() {
  const insets = useSafeAreaInsets();
  const keyboardMetrics = useKeyboardMetrics();
  const imeHeight = useRealtimeKeyboardHeight();
  const {
    composerShiftStyle,
    listShiftStyle,
    onListLayout,
    onListContentSizeChange,
    reportItemHeight,
  } = useSmartKeyboardListShift(imeHeight);
  const { accessToken, request } = useAuth();
  const {
    mamaiMessages,
    sendMaMaiMessage,
    markMaMaiRead,
    partnerStatus,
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

  const [voiceMode, setVoiceMode] = useState(false);
  const [voiceArmed, setVoiceArmed] = useState(false);
  const [recording, setRecording] = useState(false);
  const [cancelZone, setCancelZone] = useState(false);
  const [recordingDurationMs, setRecordingDurationMs] = useState(0);
  const [recordingMetering, setRecordingMetering] = useState(-45);
  const [transcribing, setTranscribing] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const partnerName = couple?.partner.nickname ?? '伴侣';

  const inputRef = useRef<{ focus: () => void; blur?: () => void } | null>(null);
  const scrollRef = useRef<{
    scrollToOffset?: (options: { offset: number; animated?: boolean }) => void;
    scrollToEnd: (options?: { animated?: boolean }) => void;
  } | null>(null);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingKeyboardFocusRef = useRef(false);
  const keyboardVisibleRef = useRef(keyboardMetrics.visible);
  const [voiceRevealAnim] = useState(() => new Animated.Value(0));
  const recordingRef = useRef(false);
  const cancelZoneRef = useRef(false);
  const startedAtRef = useRef<number | null>(null);
  const durationIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startYRef = useRef(0);
  const lastDyRef = useRef(0);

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
        partnerStatusKind: partnerStatus?.kind ?? null,
        partnerName,
        serverPrompts,
        variantIndex: promptVariant,
      }),
    [partnerName, partnerStatus?.kind, promptVariant, serverPrompts],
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
    if (holdTimer.current) clearTimeout(holdTimer.current);
    if (durationIntervalRef.current) clearInterval(durationIntervalRef.current);
    holdTimer.current = null;
    durationIntervalRef.current = null;
  }, []);

  useEffect(() => {
    keyboardVisibleRef.current = keyboardMetrics.visible;
  }, [keyboardMetrics.visible]);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const sub = Keyboard.addListener(showEvent, () => {
      if (focusTimerRef.current) {
        clearTimeout(focusTimerRef.current);
        focusTimerRef.current = null;
      }
    });
    return () => sub.remove();
  }, []);

  useEffect(() => clearTimers, [clearTimers]);
  useEffect(
    () => () => {
      if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
    },
    [],
  );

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
      setVoiceArmed(false);
      setCancelZone(false);
      cancelZoneRef.current = false;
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

  const handleVoiceGrant = (event: GestureResponderEvent) => {
    startYRef.current = gesturePageY(event) ?? 0;
    setVoiceArmed(true);
    setCancelZone(false);
    cancelZoneRef.current = false;
    lastDyRef.current = 0;
    holdTimer.current = setTimeout(async () => {
      holdTimer.current = null;
      const started = await startVoice();
      if (started) {
        const nextCancel = resolveMaMaiVoiceCancel(lastDyRef.current);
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
    const nextCancel = resolveMaMaiVoiceCancel(dy);
    cancelZoneRef.current = nextCancel;
    setCancelZone(nextCancel);
  };

  const handleVoiceRelease = () => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
    setVoiceArmed(false);
    void finishVoice(cancelZoneRef.current);
  };

  const handleVoiceTerminate = () => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
    setVoiceArmed(false);
    void finishVoice(true);
  };

  const hasContent = input.trim().length > 0;
  const showVoiceBar = voiceMode && !hasContent;

  useEffect(() => {
    if (!showVoiceBar && pendingKeyboardFocusRef.current) {
      pendingKeyboardFocusRef.current = false;
      if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
      requestAnimationFrame(() => {
        inputRef.current?.blur?.();
        inputRef.current?.focus();
      });
      focusTimerRef.current = setTimeout(() => {
        focusTimerRef.current = null;
        if (!keyboardVisibleRef.current) {
          inputRef.current?.blur?.();
          inputRef.current?.focus();
        }
      }, 60);
    }
  }, [showVoiceBar]);

  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (voiceMode || keyboardMetrics.visible) {
        setVoiceMode(false);
        inputRef.current?.blur?.();
        Keyboard.dismiss();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [keyboardMetrics.visible, voiceMode]);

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
    <Screen scroll={false} padded={false} bottomInset={false}>
      {recorderReady ? (
        <DeferredMaMaiRecorderMount onRecorder={setVoiceRecorder} />
      ) : null}
      <View style={styles.flex}>
        <View style={styles.topChrome}>
          <View style={styles.header}>
          <Pressable
            accessibilityLabel="返回"
            onPress={() => router.back()}
            style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}
          >
            <Ionicons name="chevron-back" size={21} color={colors.ink} />
          </Pressable>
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
                <Ionicons name="refresh-outline" size={14} color={colors.amberBright} />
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
                  color={view === 'preferences' ? colors.amberOn : colors.amberBright}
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
          <Ionicons name="lock-closed-outline" size={14} color={colors.amberBright} />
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
                          <ActivityIndicator size="small" color={colors.amberBright} />
                        )}
                      </View>
                    </View>
                  ) : null}
                  {showPromptCards ? (
                    <MaMaiPromptCards
                      prompts={dynamicPrompts}
                      onSelectPrompt={(suggestion) => {
                        setVoiceMode(false);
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
                          color={colors.amberBright}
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
                            <ActivityIndicator size="small" color={colors.amberOn} />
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
                                    style={styles.fillComposerButton}
                                  >
                                    <Text style={styles.fillComposerText}>
                                      填入聊天输入框
                                    </Text>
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
                    <View style={[styles.bubble, styles.mamaiBubble]}>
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
                            style={styles.fillComposerButton}
                          >
                            <Ionicons
                              name="return-down-back-outline"
                              size={14}
                              color={colors.amberOn}
                            />
                            <Text style={styles.fillComposerText}>
                              填入聊天输入框
                            </Text>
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
              style={[
                styles.composerDock,
                composerShiftStyle,
                {
                  paddingBottom: keyboardMetrics.visible
                    ? 8
                    : composerBottomPadding(insets.bottom),
                },
              ]}
            >
              {voiceError || liveError ? (
                <Text accessibilityRole="alert" style={styles.voiceError}>
                  {voiceError || liveError}
                </Text>
              ) : null}

              {recording || voiceArmed ? (
                <MaMaiVoiceOverlay
                  durationMs={recordingDurationMs}
                  metering={recordingMetering}
                  cancelling={cancelZone}
                />
              ) : null}

              <View style={styles.composerShell}>
                <View style={[styles.inputWrap, showVoiceBar && styles.hiddenInputWrap]}>
                  <TextInput
                    ref={(node) => {
                      inputRef.current = node as unknown as {
                        focus: () => void;
                        blur?: () => void;
                      } | null;
                    }}
                    accessibilityLabel="麦麦聊天输入"
                    editable={!showVoiceBar}
                    multiline
                    value={input}
                    onChangeText={setInput}
                    placeholder="和麦麦说说..."
                    placeholderTextColor="#7D7368"
                    style={styles.input}
                  />
                </View>
                {showVoiceBar ? (
                  <>
                    <Animated.View
                      style={[
                        styles.voiceHoldAnimatedWrap,
                        {
                          opacity: voiceRevealAnim.interpolate({
                            inputRange: [0, 1],
                            outputRange: [0.4, 1],
                          }),
                          transform: [
                            {
                              translateX: voiceRevealAnim.interpolate({
                                inputRange: [0, 1],
                                outputRange: [-40, 0],
                              }),
                            },
                            {
                              scaleX: voiceRevealAnim.interpolate({
                                inputRange: [0, 1],
                                outputRange: [0.9, 1],
                              }),
                            },
                          ],
                        },
                      ]}
                    >
                      <View
                        accessibilityLabel="按住说话"
                        accessibilityRole="button"
                        onStartShouldSetResponder={() => true}
                        onMoveShouldSetResponder={() => true}
                        onResponderTerminationRequest={() => false}
                        onResponderGrant={handleVoiceGrant}
                        onResponderMove={handleVoiceMove}
                        onResponderRelease={handleVoiceRelease}
                        onResponderTerminate={handleVoiceTerminate}
                        style={[
                          styles.voiceHoldBar,
                          (voiceArmed || recording) && styles.voiceHoldBarActive,
                        ]}
                      >
                        <Ionicons
                          name="mic"
                          size={18}
                          color={
                            voiceArmed || recording ? colors.amberOn : colors.amberBright
                          }
                        />
                        <Text
                          style={[
                            styles.voiceHoldText,
                            (voiceArmed || recording) && styles.voiceHoldTextActive,
                          ]}
                        >
                          {transcribing
                            ? '正在识别…'
                            : recording
                              ? '松开 结束'
                              : voiceArmed
                                ? '准备录音…'
                                : '按住 说话'}
                        </Text>
                      </View>
                    </Animated.View>
                    <Pressable
                      accessibilityLabel="展开键盘"
                      accessibilityRole="button"
                      hitSlop={6}
                      onPress={() => {
                        pendingKeyboardFocusRef.current = true;
                        setVoiceMode(false);
                      }}
                      style={({ pressed }) => [
                        styles.iconButton,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Ionicons name="keypad-outline" size={22} color={colors.ink} />
                    </Pressable>
                  </>
                ) : (
                  <>
                    {hasContent || transcribing ? (
                      <Pressable
                        accessibilityLabel="发送给麦麦"
                        accessibilityRole="button"
                        hitSlop={6}
                        disabled={!hasContent || transcribing}
                        onPress={send}
                        style={({ pressed }) => [
                          styles.sendButton,
                          pressed && styles.pressed,
                        ]}
                      >
                        {transcribing ? (
                          <ActivityIndicator color={colors.amberOn} size="small" />
                        ) : (
                          <Ionicons name="paper-plane" size={18} color={colors.amberOn} />
                        )}
                      </Pressable>
                    ) : (
                      <Pressable
                        accessibilityLabel="切换语音输入"
                        accessibilityRole="button"
                        hitSlop={6}
                        onPress={() => {
                          pendingKeyboardFocusRef.current = false;
                          if (focusTimerRef.current) {
                            clearTimeout(focusTimerRef.current);
                            focusTimerRef.current = null;
                          }
                          setVoiceError(null);
                          inputRef.current?.blur?.();
                          Keyboard.dismiss();
                          setVoiceMode(true);
                          if (process.env.JEST_WORKER_ID) {
                            voiceRevealAnim.setValue(1);
                          } else {
                            voiceRevealAnim.setValue(0);
                            Animated.timing(voiceRevealAnim, {
                              toValue: 1,
                              duration: 240,
                              easing: Easing.out(Easing.cubic),
                              useNativeDriver: true,
                            }).start();
                          }
                        }}
                        style={({ pressed }) => [
                          styles.iconButton,
                          pressed && styles.pressed,
                        ]}
                      >
                        <View style={styles.speakerCircle}>
                          <Ionicons
                            name="wifi"
                            size={13}
                            color={colors.ink}
                            style={styles.speakerWaves}
                          />
                        </View>
                      </Pressable>
                    )}
                  </>
                )}
              </View>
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

function MaMaiVoiceOverlay({
  durationMs,
  metering,
  cancelling,
}: {
  durationMs: number;
  metering: number;
  cancelling: boolean;
}) {
  const durationSeconds = Math.max(0, Math.round(durationMs / 1000));
  const normalizedLevel = Math.max(0.08, Math.min(1, (metering + 60) / 60));

  return (
    <View accessibilityLabel="麦麦正在录音" style={styles.recordingArea}>
      <LinearGradient
        colors={
          cancelling
            ? ['rgba(224,122,122,0)', 'rgba(224,122,122,0.22)', 'rgba(224,122,122,0.88)']
            : ['rgba(221,161,94,0)', 'rgba(221,161,94,0.2)', 'rgba(130,86,42,0.92)']
        }
        locations={[0, 0.54, 1]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View
        style={[
          styles.recordingBubble,
          cancelling && styles.recordingBubbleCancelling,
        ]}
      >
        <View style={styles.waveform}>
          {[0.58, 0.82, 1, 0.7, 0.9, 0.64, 0.84, 0.52, 0.76, 0.95].map(
            (height, index) => (
              <View
                key={index}
                style={[
                  styles.waveBar,
                  { height: 8 + 26 * height * normalizedLevel },
                ]}
              />
            ),
          )}
        </View>
        <Text style={styles.recordingDuration}>{durationSeconds}″</Text>
      </View>
      <Text style={styles.recordingHint}>
        {cancelling ? '松开取消' : '松手发送，上移取消'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  topChrome: {
    zIndex: 10,
    backgroundColor: colors.desk,
  },
  rigidBody: {
    zIndex: 2,
    backgroundColor: colors.desk,
  },
  header: {
    minHeight: 66,
    paddingHorizontal: spacing.x4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.x2,
  },
  headerButton: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: colors.glassSurface,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassHighlight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
  },
  headerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.x2,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: colors.glassSurface,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassHighlight,
  },
  headerPillActive: {
    backgroundColor: colors.amber,
    borderColor: colors.amber,
  },
  headerPillText: {
    color: colors.amberBright,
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
    backgroundColor: colors.warmBorder,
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
    backgroundColor: colors.mintDark,
    borderWidth: 2,
    borderColor: colors.desk,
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
    minHeight: 38,
    marginHorizontal: spacing.x4,
    borderRadius: 12,
    paddingHorizontal: spacing.x3,
    backgroundColor: colors.glassSurface,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassHighlight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
  },
  privateText: {
    color: colors.amberBright,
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
    backgroundColor: colors.glassSurface,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassHighlight,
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
    color: colors.amberBright,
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
    backgroundColor: colors.glassBubblePartner,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassHighlight,
    borderBottomLeftRadius: 6,
  },
  myBubble: {
    backgroundColor: colors.glassBubbleMine,
    borderWidth: 1,
    borderColor: 'rgba(233, 185, 127, 0.36)',
    borderTopColor: 'rgba(255, 240, 214, 0.28)',
    borderBottomRightRadius: 6,
  },
  messageText: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
  },
  myMessageText: {
    color: colors.ink,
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
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(221, 161, 94, 0.35)',
    gap: spacing.x2,
  },
  systemCardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  systemCardTitle: {
    color: colors.amberBright,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
  },
  analysisBox: {
    paddingTop: spacing.x2,
    gap: spacing.x2,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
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
    marginTop: spacing.x2,
    padding: spacing.x3,
    borderRadius: 12,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.warmBorder,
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
  fillComposerText: {
    color: colors.amberOn,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '700',
  },
  composerDock: {
    backgroundColor: colors.glassSurfaceStrong,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.glassBorder,
  },
  voiceError: {
    paddingHorizontal: spacing.x4,
    paddingTop: spacing.x2,
    color: colors.danger,
    fontFamily: fonts.body,
    fontSize: 11,
    textAlign: 'center',
  },
  composerShell: {
    minHeight: 54,
    marginHorizontal: spacing.x3,
    marginVertical: spacing.x2,
    paddingHorizontal: spacing.x2,
    paddingVertical: 5,
    borderRadius: 18,
    backgroundColor: colors.glassSurface,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassHighlight,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.x2,
  },
  inputWrap: {
    flex: 1,
  },
  hiddenInputWrap: {
    display: 'none',
  },
  input: {
    width: '100%',
    minHeight: 42,
    maxHeight: 108,
    borderRadius: 12,
    paddingHorizontal: spacing.x3,
    paddingVertical: Platform.OS === 'ios' ? 10 : 8,
    color: colors.ink,
    backgroundColor: 'transparent',
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 21,
  },
  iconButton: {
    width: 38,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  speakerCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.6,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  speakerWaves: {
    transform: [{ rotate: '90deg' }],
    marginLeft: 1,
  },
  voiceHoldAnimatedWrap: {
    flex: 1,
  },
  voiceHoldBar: {
    width: '100%',
    minHeight: 42,
    borderRadius: 12,
    backgroundColor: colors.surfaceRaised,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
  },
  voiceHoldBarActive: {
    backgroundColor: colors.amber,
  },
  voiceHoldText: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 15,
    fontWeight: '700',
  },
  voiceHoldTextActive: {
    color: colors.amberOn,
  },
  sendButton: {
    width: 42,
    height: 42,
    borderRadius: radius.medium,
    backgroundColor: colors.amber,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.72,
  },
  recordingArea: {
    minHeight: 180,
    paddingHorizontal: spacing.x5,
    paddingTop: spacing.x5,
    paddingBottom: spacing.x4,
    justifyContent: 'flex-end',
    gap: spacing.x3,
    overflow: 'hidden',
  },
  recordingBubble: {
    alignSelf: 'center',
    minWidth: 230,
    minHeight: 68,
    borderRadius: 20,
    paddingHorizontal: spacing.x5,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.amber,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x4,
  },
  recordingBubbleCancelling: {
    backgroundColor: colors.danger,
    borderColor: colors.danger,
  },
  waveform: {
    flex: 1,
    height: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  waveBar: {
    width: 4,
    borderRadius: 2,
    backgroundColor: colors.amberBright,
  },
  recordingDuration: {
    minWidth: 38,
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 16,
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
});
