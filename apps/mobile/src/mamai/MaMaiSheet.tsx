import { Ionicons } from '@expo/vector-icons';
import {
  type MutableRefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  FlatList,
  type GestureResponderEvent,
  Modal,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Reanimated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useOptionalAuth } from '@/auth/AuthContext';
import type {
  ConflictAnalysisRecord,
  MaMaiApiMessage,
  MaMaiTransport,
} from '@/api/mamai';
import { composerBottomPadding } from '@/components/keyboardOverlap';
import {
  AppKeyboardProvider,
  useRealtimeKeyboardState,
  useSmartKeyboardListShift,
} from '@/components/keyboardSync';
import { MaMaiAvatar } from '@/components/UserAvatar';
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
import type { RealtimeMessage } from '@/messages/transport';
import type { PrivateVentTransport, VoiceRecorder } from '@/privateVent/types';
import type { SpeechToTextTransport } from '@/speechToText/types';
import { fonts, spacing, type ThemeColors } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';
import type { TimeMateTheme } from '@/theme/themeTokens';

type SheetView = 'chat' | 'preferences';

let localIdCounter = 0;

function nextLocalMessageId(prefix: string): string {
  localIdCounter += 1;
  return `${prefix}-${Date.now()}-${localIdCounter}`;
}

function nowIsoString(): string {
  return new Date().toISOString();
}

function previewOfMessage(message: RealtimeMessage | null | undefined): string {
  if (!message) return '';
  if (message.message_type === 'capsule') return '[封存的情感胶囊]';
  if (message.message_type === 'voice') {
    const durationMs = Number(message.metadata?.duration_ms ?? 0);
    return durationMs > 0
      ? `语音 ${Math.max(1, Math.round(durationMs / 1000))}″`
      : '[语音消息]';
  }
  if (message.content.trim()) return message.content.trim();
  const labels: Record<string, string> = {
    image: '[图片消息]',
    voice: '[语音消息]',
    video: '[视频消息]',
    file: '[文件消息]',
  };
  return labels[message.message_type] ?? '[消息]';
}

interface MaMaiSheetProps {
  visible: boolean;
  onClose: () => void;
  selectedMessage?: RealtimeMessage | null;
  onClearSelectedMessage?: () => void;
  partnerName?: string;
  mamaiTransport?: MaMaiTransport;
  privateVentTransport?: PrivateVentTransport;
  voiceRecorder?: VoiceRecorder;
  speechToTextTransport?: SpeechToTextTransport;
  onPutInComposer: (text: string) => void;
}

export function MaMaiSheet(props: MaMaiSheetProps) {
  const [composerDismissSignal, setComposerDismissSignal] = useState(0);
  const composerModeRef = useRef<ComposerPanelMode>('none');

  const handleRequestClose = useCallback(() => {
    if (composerModeRef.current !== 'none') {
      setComposerDismissSignal((n) => n + 1);
      return;
    }
    props.onClose();
  }, [props]);

  return (
    <Modal
      visible={props.visible}
      transparent
      animationType="slide"
      onRequestClose={handleRequestClose}
    >
      <AppKeyboardProvider>
        <MaMaiSheetContent
          {...props}
          composerDismissSignal={composerDismissSignal}
          setComposerDismissSignal={setComposerDismissSignal}
          composerModeRef={composerModeRef}
        />
      </AppKeyboardProvider>
    </Modal>
  );
}

interface MaMaiSheetContentProps extends MaMaiSheetProps {
  composerDismissSignal: number;
  setComposerDismissSignal: React.Dispatch<React.SetStateAction<number>>;
  composerModeRef: MutableRefObject<ComposerPanelMode>;
}

function MaMaiSheetContent({
  visible,
  onClose,
  selectedMessage = null,
  onClearSelectedMessage,
  partnerName = '伴侣',
  mamaiTransport,
  voiceRecorder,
  speechToTextTransport,
  onPutInComposer,
  composerDismissSignal,
  setComposerDismissSignal,
  composerModeRef,
}: MaMaiSheetContentProps) {
  const insets = useSafeAreaInsets();
  const { colors: themeColors, theme } = useTheme();
  const styles = useMemo(
    () => createStyles(themeColors, theme),
    [themeColors, theme],
  );
  const { height: imeHeight, progress: imeProgress } = useRealtimeKeyboardState();
  const {
    composerShiftStyle,
    listShiftStyle,
    onListLayout,
    onListContentSizeChange,
    reportItemHeight,
  } = useSmartKeyboardListShift(imeHeight, undefined, insets.bottom);
  const currentUserId = useOptionalAuth()?.user?.id ?? null;

  const [view, setView] = useState<SheetView>('chat');
  const [messages, setMessages] = useState<MaMaiApiMessage[]>(() =>
    process.env.JEST_WORKER_ID ? [] : getCachedMaMaiMessages(currentUserId) ?? [],
  );
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [serverPrompts, setServerPrompts] = useState<string[] | null>(null);
  const [promptVariant, setPromptVariant] = useState(0);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [streamingText, setStreamingText] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);
  const [composerMode, setComposerMode] = useState<ComposerPanelMode>('none');
  const [recordingVoice, setRecordingVoice] = useState(false);
  const [recordingDurationMs, setRecordingDurationMs] = useState(0);
  const [recordingMetering, setRecordingMetering] = useState(-45);
  const [transcribingVoice, setTranscribingVoice] = useState(false);
  const recordingVoiceRef = useRef(false);
  const voiceStartedAtRef = useRef<number | null>(null);
  const durationIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const listTouchStartRef = useRef<{ x: number; y: number } | null>(null);

  const [analysisByMessageId, setAnalysisByMessageId] = useState<
    Record<string, ConflictAnalysisRecord>
  >({});
  const [analyzingMessageId, setAnalyzingMessageId] = useState<string | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const showPreferencesButton = Boolean(
    mamaiTransport?.listMemories || mamaiTransport?.getMonitoringConsent,
  );

  const scrollRef = useRef<{
    scrollToOffset?: (options: { offset: number; animated?: boolean }) => void;
    scrollToEnd: (options?: { animated?: boolean }) => void;
  } | null>(null);
  const shouldPinBottomRef = useRef(true);
  const isAtBottomRef = useRef(true);
  const scrollEndTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reversedMessages = useMemo(() => [...messages].reverse(), [messages]);
  const isInverted = reversedMessages.length > 0;
  const isInvertedRef = useRef(isInverted);
  useEffect(() => {
    isInvertedRef.current = isInverted;
  }, [isInverted]);

  const scrollToEnd = useCallback((animated = true) => {
    shouldPinBottomRef.current = true;
    isAtBottomRef.current = true;
    const scrollBottom = () => {
      if (
        isInvertedRef.current &&
        typeof scrollRef.current?.scrollToOffset === 'function'
      ) {
        scrollRef.current.scrollToOffset({ offset: 0, animated });
      } else {
        scrollRef.current?.scrollToEnd({ animated });
      }
    };
    scrollBottom();
    requestAnimationFrame(scrollBottom);
    if (!process.env.JEST_WORKER_ID && !animated) {
      if (scrollEndTimerRef.current) clearTimeout(scrollEndTimerRef.current);
      scrollEndTimerRef.current = setTimeout(() => {
        scrollEndTimerRef.current = null;
        scrollBottom();
      }, 60);
    }
  }, []);

  useEffect(() => {
    composerModeRef.current = composerMode;
  }, [composerMode, composerModeRef]);

  useEffect(
    () => () => {
      if (scrollEndTimerRef.current) {
        clearTimeout(scrollEndTimerRef.current);
      }
      if (durationIntervalRef.current) {
        clearInterval(durationIntervalRef.current);
      }
    },
    [],
  );

  const quickPrompts = useMemo(
    () =>
      pickDynamicMaMaiPrompts({
        hasQuotedMessage: Boolean(selectedMessage),
        partnerName,
        serverPrompts,
        variantIndex: promptVariant,
      }),
    [partnerName, promptVariant, selectedMessage, serverPrompts],
  );

  const handleClose = useCallback(() => {
    setView('chat');
    setChatError(null);
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!visible) return;
    if (view === 'chat') {
      shouldPinBottomRef.current = true;
      isAtBottomRef.current = true;
      scrollToEnd(false);
    }
  }, [scrollToEnd, view, visible]);

  useEffect(() => {
    if (!visible || !mamaiTransport) return;
    let cancelled = false;
    void Promise.resolve().then(async () => {
      if (cancelled) return;
      setLoadingHistory(true);
      setChatError(null);
      try {
        const data = await mamaiTransport.loadHistory();
        if (cancelled) return;
        shouldPinBottomRef.current = true;
        isAtBottomRef.current = true;
        setMessages(data.items);
        setCachedMaMaiMessages(currentUserId, data.items);
        if (data.quick_prompts.length > 0) {
          setServerPrompts(data.quick_prompts);
        }
        scrollToEnd(false);
      } catch {
        if (!cancelled) {
          setChatError('暂时没能连上麦麦，请稍后再试。');
        }
      } finally {
        if (!cancelled) {
          setLoadingHistory(false);
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [mamaiTransport, scrollToEnd, visible, currentUserId]);

  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { layoutMeasurement, contentOffset, contentSize } = event.nativeEvent;
      const atBottom = isInvertedRef.current
        ? contentOffset.y <= 48
        : contentSize.height - (contentOffset.y + layoutMeasurement.height) <= 48;
      isAtBottomRef.current = atBottom;
      if (!atBottom) {
        shouldPinBottomRef.current = false;
      }
    },
    [],
  );

  const handleSendChat = async (
    overrideText?: string,
    vocalEmotion?: string | null,
  ) => {
    const trimmed = (overrideText ?? input).trim();
    if (!trimmed || sending) return;
    setSending(true);
    setChatError(null);
    if (!overrideText) setInput('');

    const optimisticUserId = nextLocalMessageId('local-user');
    const optimisticUser: MaMaiApiMessage = {
      id: optimisticUserId,
      episode_id: 'pending',
      role: 'user',
      content: trimmed,
      anchor_message_id: selectedMessage?.id ?? null,
      anchor_preview: selectedMessage ? previewOfMessage(selectedMessage) : null,
      quick_prompts: [],
      created_at: nowIsoString(),
    };

    if (!mamaiTransport) {
      const localDraft =
        trimmed.includes('回复') || trimmed.includes('开口')
          ? '我看到你发的消息了，这件事我有点在意，方便的时候我们可以慢慢聊聊吗？'
          : null;
      const localReply: MaMaiApiMessage = localDraft
        ? {
            id: nextLocalMessageId('local-ai'),
            episode_id: 'local',
            role: 'assistant',
            content: `好，不绕弯子，你可以先试着用这句温柔起手：「${localDraft}」`,
            suggested_draft: localDraft,
            table: {
              headers: ['回应角度', '适用效果'],
              rows: [
                ['柔和起手', '降温不指责，让对方更愿意听完'],
                ['明确需要', '温和说出具体期待，减少猜忌'],
              ],
            },
            draft_cards: [
              { label: '柔和起手', text: localDraft },
              {
                label: '明确需要',
                text: '我现在心里有点委屈，等你忙完方便时我们好好聊几句可以吗？',
              },
            ],
            quick_prompts: quickPrompts,
            created_at: nowIsoString(),
          }
        : {
            id: nextLocalMessageId('local-ai'),
            episode_id: 'local',
            role: 'assistant',
            content: '我听见你了。先帮你把浅层感受对一对，接下来按你舒服的节奏聊：',
            suggested_draft: null,
            questions: [
              {
                id: 'local-q1',
                title: '下面哪种感觉最贴近你此刻的心境？',
                allow_multiple: true,
                options: [
                  '有点委屈，觉得期待落空了',
                  '想说出来但怕吵僵',
                  '今天比较累，想被温柔接住',
                ],
              },
              {
                id: 'local-q2',
                title: '你想怎么继续这一步？',
                allow_multiple: false,
                options: [
                  '浅聊快回：问我1轮倾向马上拟回复',
                  '深度梳理：分2~3轮理清真正卡点',
                  '先不深聊：先陪我待会儿就好',
                ],
              },
            ],
            quick_prompts: quickPrompts,
            created_at: nowIsoString(),
          };
      setMessages((current) => [...current, optimisticUser, localReply]);
      setSending(false);
      scrollToEnd();
      return;
    }

    setMessages((current) => [...current, optimisticUser]);
    setStreamingText('');
    scrollToEnd();

    try {
      const response = mamaiTransport.streamMessage
        ? await mamaiTransport.streamMessage(trimmed, {
            selectedMessageId: selectedMessage?.id ?? null,
            vocalEmotion: vocalEmotion ?? null,
            onMeta: ({ user_message }) => {
              setMessages((current) =>
                current.map((item) =>
                  item.id === optimisticUserId ? user_message : item,
                ),
              );
            },
            onDelta: (delta) => {
              setStreamingText((prev) => `${prev ?? ''}${delta}`);
              scrollToEnd();
            },
          })
        : vocalEmotion
          ? await mamaiTransport.sendMessage(
              trimmed,
              selectedMessage?.id ?? null,
              vocalEmotion,
            )
          : await mamaiTransport.sendMessage(trimmed, selectedMessage?.id ?? null);

      setMessages((current) => {
        const replaced = current.map((item) =>
          item.id === optimisticUserId ? response.user_message : item,
        );
        const existsUser = replaced.some(
          (item) => item.id === response.user_message.id,
        );
        const withUser = existsUser ? replaced : [...replaced, response.user_message];
        return [...withUser, response.assistant_message];
      });
      if (response.quick_prompts.length > 0) {
        setServerPrompts(response.quick_prompts);
      }
      scrollToEnd();
    } catch {
      setMessages((current) =>
        current.filter((item) => item.id !== optimisticUserId),
      );
      setChatError('麦麦刚才走神了一下，请再试一次。');
    } finally {
      setStreamingText(null);
      setSending(false);
    }
  };

  const handleNewTopic = async () => {
    if (sending) return;
    setChatError(null);
    setPromptVariant((v) => v + 1);
    if (!mamaiTransport) {
      setMessages((current) => [
        ...current,
        {
          id: nextLocalMessageId('local-divider'),
          episode_id: 'local',
          role: 'divider',
          content: '开始新话题',
          quick_prompts: [],
          created_at: nowIsoString(),
        },
      ]);
      setServerPrompts(null);
      scrollToEnd();
      return;
    }
    try {
      const res = await mamaiTransport.startNewTopic(selectedMessage?.id ?? null);
      setMessages((current) => [...current, res.divider_message]);
      setServerPrompts(res.quick_prompts.length > 0 ? res.quick_prompts : null);
      scrollToEnd();
    } catch {
      setChatError('暂时无法切换新话题，请稍后重试。');
    }
  };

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

  const showPromptCards =
    !loadingHistory &&
    (messages.length === 0 ||
      messages[messages.length - 1]?.role === 'divider' ||
      (Boolean(selectedMessage) &&
        messages[messages.length - 1]?.anchor_message_id !== selectedMessage?.id));

  const handleStartSheetVoice = useCallback(async (): Promise<boolean> => {
    if (!voiceRecorder || !speechToTextTransport || sending || transcribingVoice) {
      return false;
    }
    setChatError(null);
    const granted = await voiceRecorder.requestPermission();
    if (!granted) {
      setChatError('需要麦克风权限才能发送语音');
      return false;
    }
    try {
      await voiceRecorder.start();
      recordingVoiceRef.current = true;
      voiceStartedAtRef.current = Date.now();
      setRecordingVoice(true);
      setRecordingDurationMs(0);
      setRecordingMetering(-45);
      if (durationIntervalRef.current) clearInterval(durationIntervalRef.current);
      durationIntervalRef.current = setInterval(() => {
        if (!recordingVoiceRef.current || !voiceStartedAtRef.current) return;
        const status = voiceRecorder.getStatus?.();
        setRecordingDurationMs(status?.duration_ms ?? Date.now() - voiceStartedAtRef.current);
        if (typeof status?.metering === 'number') {
          setRecordingMetering(status.metering);
        }
      }, 100);
      return true;
    } catch {
      setChatError('录音启动失败，请再试一次');
      return false;
    }
  }, [sending, speechToTextTransport, transcribingVoice, voiceRecorder]);

  const handleFinishSheetVoice = useCallback(
    async (cancel = false) => {
      if (!recordingVoiceRef.current || !voiceRecorder) return;
      recordingVoiceRef.current = false;
      if (durationIntervalRef.current) {
        clearInterval(durationIntervalRef.current);
        durationIntervalRef.current = null;
      }
      setRecordingVoice(false);
      const elapsed = voiceStartedAtRef.current
        ? Date.now() - voiceStartedAtRef.current
        : 0;
      voiceStartedAtRef.current = null;
      setRecordingDurationMs(0);
      setRecordingMetering(-45);
      if (cancel) {
        await voiceRecorder.cancel().catch(() => undefined);
        return;
      }
      let audio;
      try {
        audio = await voiceRecorder.stop();
      } catch {
        setChatError('录音没有保存成功，请重试');
        return;
      }
      const effectiveDurationMs = Math.max(audio.duration_ms, elapsed);
      if (effectiveDurationMs < 600) {
        await voiceRecorder.discard(audio).catch(() => undefined);
        setChatError('说话时间太短');
        return;
      }
      if (!speechToTextTransport) {
        await voiceRecorder.discard(audio).catch(() => undefined);
        return;
      }
      setTranscribingVoice(true);
      try {
        const result = await speechToTextTransport.transcribe(
          { ...audio, duration_ms: effectiveDurationMs },
          () => undefined,
        );
        const text = result.transcript.trim();
        if (text) {
          await handleSendChat(text, result.vocal_emotion ?? null);
        }
      } catch {
        setChatError('语音识别暂时失败，请重试');
      } finally {
        await voiceRecorder.discard(audio).catch(() => undefined);
        setTranscribingVoice(false);
      }
    },
    [handleSendChat, speechToTextTransport, voiceRecorder],
  );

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
    [composerMode, setComposerDismissSignal],
  );

  const handleListScrollBeginDrag = useCallback(() => {
    if (composerMode === 'keyboard') {
      setComposerDismissSignal((n) => n + 1);
    }
  }, [composerMode, setComposerDismissSignal]);

  return (
    <View style={styles.modalRoot}>
      <Pressable
        accessibilityLabel="关闭麦麦弹层"
        onPress={handleClose}
        style={styles.backdrop}
      />
      <View
        testID="mamai-sheet-container"
        style={[
          styles.sheet,
          {
            paddingBottom: composerBottomPadding(insets.bottom),
          },
        ]}
      >
          <View style={styles.handle} />

          <View style={styles.header}>
            <View style={styles.identity}>
              <MaMaiAvatar size={40} />
              <View style={styles.identityCopy}>
                <Text style={styles.title}>麦麦</Text>
                <Text numberOfLines={1} style={styles.subtitle}>
                  只对你自己可见 · 不会替你发给{partnerName}
                </Text>
              </View>
            </View>
            <View style={styles.headerActions}>
              {view === 'chat' ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="开始新话题"
                  onPress={() => void handleNewTopic()}
                  style={({ pressed }) => [styles.headerPill, pressed && styles.pressed]}
                >
                  <Ionicons name="refresh-outline" size={14} color={themeColors.amberBright} />
                  <Text style={styles.headerPillText}>新话题</Text>
                </Pressable>
              ) : null}
              {showPreferencesButton ? (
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
                    color={view === 'preferences' ? themeColors.amberOn : themeColors.amberBright}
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
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="关闭麦麦"
                onPress={handleClose}
                style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}
              >
                <Ionicons name="close" size={19} color={themeColors.inkSoft} />
              </Pressable>
            </View>
          </View>

          {view === 'preferences' && mamaiTransport ? (
            <ScrollView
              style={styles.scrollArea}
              contentContainerStyle={styles.preferencesBody}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <MaMaiPreferencesPanel
                transport={mamaiTransport}
                active={visible && view === 'preferences'}
              />
            </ScrollView>
          ) : (
            <View style={styles.body}>
              <Reanimated.View style={[styles.scrollArea, listShiftStyle]}>
              <FlatList
                testID="mamai-sheet-list"
                ref={(node) => {
                  scrollRef.current = node as unknown as {
                    scrollToOffset?: (options: {
                      offset: number;
                      animated?: boolean;
                    }) => void;
                    scrollToEnd: (options?: { animated?: boolean }) => void;
                  } | null;
                }}
                style={styles.scrollArea}
                data={reversedMessages}
                inverted={isInverted}
                keyExtractor={(item) => item.id}
                initialNumToRender={10}
                maxToRenderPerBatch={6}
                windowSize={5}
                onLayout={onListLayout}
                onContentSizeChange={onListContentSizeChange}
                onTouchStart={handleListTouchStart}
                onTouchEnd={handleListTouchEnd}
                onScrollBeginDrag={handleListScrollBeginDrag}
                keyboardDismissMode="on-drag"
                contentContainerStyle={[
                  styles.messagesContainer,
                  isInverted && styles.invertedMessages,
                ]}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                onScroll={handleScroll}
                scrollEventThrottle={16}
                ListHeaderComponent={
                  <>
                    {streamingText !== null ? (
                      <View style={styles.mamaiBlock}>
                        <View style={styles.mamaiSenderRow}>
                          <MaMaiAvatar size={18} />
                          <Text style={styles.mamaiSenderName}>麦麦</Text>
                        </View>
                        <View style={[styles.bubble, styles.assistantBubble]}>
                          {streamingText ? (
                            <Text style={styles.bubbleText}>{streamingText}</Text>
                          ) : (
                            <ActivityIndicator
                              size="small"
                              color={themeColors.amberBright}
                            />
                          )}
                        </View>
                      </View>
                    ) : null}

                    {showPromptCards ? (
                      <MaMaiPromptCards
                        prompts={quickPrompts}
                        onSelectPrompt={(prompt) => void handleSendChat(prompt)}
                        onRefreshPrompts={() => setPromptVariant((v) => v + 1)}
                      />
                    ) : null}
                  </>
                }
                ListFooterComponent={
                  <>
                    {loadingHistory ? (
                      <View style={styles.loadingRow}>
                        <ActivityIndicator size="small" color={themeColors.amber} />
                        <Text style={styles.loadingText}>正在点亮私密记录…</Text>
                      </View>
                    ) : null}

                    {!loadingHistory && messages.length === 0 ? (
                      <View style={styles.openerCard}>
                        <Text style={styles.openerText}>
                          {selectedMessage
                            ? '我陪你一起看看这句消息，你可以点下面一个念头或直接说说感受'
                            : '这里是只属于你的暖灯角落\n想顺一顺情绪或找一句温和表达，我都在'}
                        </Text>
                      </View>
                    ) : null}
                  </>
                }
                renderItem={({ item }) => {
                  if (item.role === 'divider') {
                    return (
                      <View key={item.id} style={styles.dividerRow}>
                        <View style={styles.dividerLine} />
                        <Text style={styles.dividerText}>
                          {item.content || '开始新话题'}
                        </Text>
                        <View style={styles.dividerLine} />
                      </View>
                    );
                  }

                  if (item.role === 'system_card') {
                    const isStateCard = item.card_type === 'relationship_state';
                    const analysisRecord = analysisByMessageId[item.id];
                    return (
                      <View key={item.id} style={styles.systemCard}>
                        <View style={styles.systemCardHead}>
                          <Ionicons
                            name={isStateCard ? 'pulse-outline' : 'heart-outline'}
                            size={15}
                            color={themeColors.amberBright}
                          />
                          <Text style={styles.systemCardTitle}>
                            {isStateCard ? '关系沟通状态卡片' : '安全支持提示'}
                          </Text>
                        </View>
                        <Text style={styles.bubbleText}>{item.content}</Text>
                        {isStateCard &&
                        mamaiTransport?.requestConflictAnalysis &&
                        !analysisRecord ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="请麦麦帮我梳理"
                            disabled={analyzingMessageId === item.id}
                            onPress={() => void handleRequestConflictAnalysis(item)}
                            style={styles.fillComposerButton}
                          >
                            {analyzingMessageId === item.id ? (
                              <ActivityIndicator size="small" color={themeColors.amberOn} />
                            ) : (
                              <Text style={styles.fillComposerText}>请麦麦帮我梳理</Text>
                            )}
                          </Pressable>
                        ) : null}
                        {analysisError ? (
                          <Text style={styles.errorText}>{analysisError}</Text>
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
                                      onPress={() => onPutInComposer(rec)}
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

                  const mine = item.role === 'user';
                  if (mine) {
                    return (
                      <View
                        key={item.id}
                        onLayout={(e) =>
                          reportItemHeight(item.id, e.nativeEvent.layout.height)
                        }
                        style={[styles.messageRow, styles.messageRowMine]}
                      >
                        <View style={[styles.bubble, styles.userBubble]}>
                          {item.anchor_preview ? (
                            <Text numberOfLines={1} style={styles.bubbleQuote}>
                              引用：{item.anchor_preview}
                            </Text>
                          ) : null}
                          <Text style={[styles.bubbleText, styles.userBubbleText]}>
                            {item.content}
                          </Text>
                        </View>
                      </View>
                    );
                  }
                  return (
                    <View
                      key={item.id}
                      onLayout={(e) =>
                        reportItemHeight(item.id, e.nativeEvent.layout.height)
                      }
                      style={styles.mamaiBlock}
                    >
                      <View style={styles.mamaiSenderRow}>
                        <MaMaiAvatar size={18} />
                        <Text style={styles.mamaiSenderName}>麦麦</Text>
                      </View>
                      <View style={[styles.bubble, styles.assistantBubble]}>
                        <Text style={styles.bubbleText}>{item.content}</Text>
                        {item.table ? <MaMaiTableView table={item.table} /> : null}
                        {item.questions && item.questions.length > 0 ? (
                          <MaMaiQuestionGroupView
                            questions={item.questions}
                            disabled={sending}
                            onSubmitAnswers={(answerText) => void handleSendChat(answerText)}
                          />
                        ) : null}
                        {item.draft_cards && item.draft_cards.length > 0 ? (
                          <MaMaiDraftCardsView
                            draftCards={item.draft_cards}
                            onFill={onPutInComposer}
                          />
                        ) : item.suggested_draft ? (
                          <View style={styles.draftCallout}>
                            <Text style={styles.draftCalloutText}>
                              参考表达：「{item.suggested_draft}」
                            </Text>
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel="填入聊天输入框"
                              onPress={() => {
                                if (item.suggested_draft) {
                                  onPutInComposer(item.suggested_draft);
                                }
                              }}
                              style={styles.fillComposerButton}
                            >
                              <Ionicons
                                name="return-down-back-outline"
                                size={14}
                                color={themeColors.amberOn}
                              />
                              <Text style={styles.fillComposerText}>填入聊天输入框</Text>
                            </Pressable>
                          </View>
                        ) : null}
                      </View>
                    </View>
                  );
                }}
              />
              </Reanimated.View>

              <Reanimated.View style={[composerShiftStyle, styles.composerDock]}>
              {selectedMessage ? (
                <View style={styles.anchorBanner}>
                  <Ionicons
                    name="chatbox-ellipses-outline"
                    size={14}
                    color={themeColors.amberBright}
                  />
                  <Text numberOfLines={2} style={styles.anchorText}>
                    围绕这句聊：{previewOfMessage(selectedMessage)}
                  </Text>
                  {onClearSelectedMessage ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="取消引用消息"
                      onPress={onClearSelectedMessage}
                    >
                      <Ionicons name="close-circle" size={16} color={themeColors.inkSoft} />
                    </Pressable>
                  ) : null}
                </View>
              ) : null}

              {chatError ? (
                <Text accessibilityRole="alert" style={styles.errorText}>
                  {chatError}
                </Text>
              ) : null}

              <MessageComposer
                value={input}
                onChangeText={setInput}
                onSend={() => void handleSendChat()}
                onVoiceStart={handleStartSheetVoice}
                onVoiceRelease={() => void handleFinishSheetVoice(false)}
                onVoiceCancel={() => void handleFinishSheetVoice(true)}
                recording={recordingVoice}
                recordingDurationMs={recordingDurationMs}
                recordingMetering={recordingMetering}
                uploading={transcribingVoice || sending}
                capabilities={{
                  voice: Boolean(voiceRecorder && speechToTextTransport),
                  emoji: false,
                  toolbar: false,
                }}
                voiceGestureMode="two_zone"
                placeholder="和麦麦说说，这里只对你可见…"
                inputAccessibilityLabel="跟麦麦说说"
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
      </View>
  );
}

const createStyles = (colors: ThemeColors, theme: TimeMateTheme) => StyleSheet.create({
  modalRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(10, 8, 7, 0.64)',
  },
  sheet: {
    height: '84%',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    // v4 fixup（票06同规）：浮层近不透明暖面走 bubbleOther（深 0.88 与旧面同
    // 不透明度、浅 0.92），边走 border.subtle，深浅同步。
    backgroundColor: theme.surface.bubbleOther,
    borderTopWidth: 1,
    borderColor: theme.border.subtle,
    paddingTop: spacing.x2,
    paddingHorizontal: spacing.x4,
  },
  composerDock: {
    // 输入栏上方仅留 0.5px 极细分割线。底色由 sheet 本身的
    // bubbleOther（深 0.88 / 浅 0.92）提供，与 MessageComposer 透明根容器
    // 叠加后仍在 spec 85%–92% 融合区间内，故此处不再另铺底色。
    borderTopWidth: 0.5,
    borderTopColor: theme.border.subtle,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.text.muted,
    marginBottom: spacing.x3,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.x2,
    paddingBottom: spacing.x2,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.border.subtle,
  },
  identity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
    flex: 1,
  },
  identityCopy: {
    flex: 1,
  },
  title: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 16,
    fontWeight: '700',
  },
  subtitle: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
  },
  headerActions: {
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
    backgroundColor: theme.surface.l1,
    borderWidth: 1,
    borderColor: theme.border.subtle,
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
  closeButton: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.surface.l1,
    borderWidth: 1,
    borderColor: theme.border.subtle,
  },
  pressed: {
    opacity: 0.78,
  },
  body: {
    flex: 1,
    marginTop: spacing.x2,
  },
  scrollArea: {
    flex: 1,
  },
  preferencesBody: {
    paddingVertical: spacing.x3,
    gap: spacing.x3,
  },
  messagesContainer: {
    paddingVertical: spacing.x2,
    gap: spacing.x3,
    paddingBottom: spacing.x4,
  },
  invertedMessages: {
    flexGrow: 1,
    justifyContent: 'flex-end',
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
    paddingVertical: spacing.x4,
  },
  loadingText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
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
  userBubble: {
    // v4 fixup：我方气泡与票06规格一致走 bubbleSelf token，深浅同步。
    backgroundColor: theme.surface.bubbleSelf,
    borderWidth: 1,
    borderColor: theme.border.bubbleSelf,
    borderBottomRightRadius: 6,
  },
  assistantBubble: {
    // v4 fixup：对方/麦麦气泡与票06规格一致走 bubbleOther token，深浅同步。
    backgroundColor: theme.surface.bubbleOther,
    borderWidth: 1,
    borderColor: theme.border.subtle,
    borderBottomLeftRadius: 6,
  },
  bubbleQuote: {
    color: colors.amberBright,
    fontFamily: fonts.body,
    fontSize: 10,
    marginBottom: 4,
  },
  bubbleText: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
  },
  userBubbleText: {
    color: colors.ink,
  },
  draftCallout: {
    marginTop: spacing.x2,
    padding: spacing.x3,
    borderRadius: 12,
    // v4 fixup：气泡内建议子卡走 nested（与麦麦页同名样式同规）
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
  fillComposerText: {
    color: colors.amberOn,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '700',
  },
  anchorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
    paddingHorizontal: spacing.x3,
    paddingVertical: spacing.x2,
    borderRadius: 12,
    backgroundColor: theme.surface.l1,
    borderWidth: 1,
    borderColor: theme.border.bubbleSelf,
    marginBottom: spacing.x2,
  },
  anchorText: {
    flex: 1,
    color: colors.amberBright,
    fontFamily: fonts.body,
    fontSize: 11,
  },
  errorText: {
    color: colors.danger,
    fontFamily: fonts.body,
    fontSize: 11,
    marginBottom: spacing.x1,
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
    color: colors.amberBright,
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
  },});
