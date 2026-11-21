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
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { createMaMaiTransport, type MaMaiApiMessage } from '@/api/mamai';
import { useAuth } from '@/auth/AuthContext';
import { Screen } from '@/components/AppChrome';
import {
  composerBottomPadding,
  manualKeyboardPadding,
  useKeyboardMetrics,
} from '@/components/keyboardOverlap';
import { MaMaiAvatar } from '@/components/UserAvatar';
import { useCouple } from '@/couples/CoupleContext';
import { createExpoVoiceRecorder } from '@/privateVent/recorder';
import { usePrototype } from '@/prototype/PrototypeContext';
import { createSpeechToTextTransport } from '@/speechToText/transport';
import { colors, fonts, spacing } from '@/theme';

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
  const { accessToken, request } = useAuth();
  const { mamaiMessages, sendMaMaiMessage, markMaMaiRead } = usePrototype();
  const { couple } = useCouple();
  const [input, setInput] = useState('');
  const [liveMessages, setLiveMessages] = useState<MaMaiApiMessage[] | null>(null);
  const [livePrompts, setLivePrompts] = useState<string[]>([
    '我想整理今晚的情绪',
    '帮我看看怎么回复',
    '陪我想清楚一件事',
  ]);
  const [sendingLive, setSendingLive] = useState(false);
  const [streamingReply, setStreamingReply] = useState<string | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [localDividers, setLocalDividers] = useState<number[]>([]);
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
    scrollToEnd: (options?: { animated?: boolean }) => void;
  } | null>(null);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingKeyboardFocusRef = useRef(false);
  const keyboardVisibleRef = useRef(keyboardMetrics.visible);
  const recordingRef = useRef(false);
  const cancelZoneRef = useRef(false);
  const startedAtRef = useRef<number | null>(null);
  const durationIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startYRef = useRef(0);
  const lastDyRef = useRef(0);

  const audioRecorder = useAudioRecorder({
    ...RecordingPresets.HIGH_QUALITY,
    isMeteringEnabled: true,
  });
  const voiceRecorder = useMemo(
    () => createExpoVoiceRecorder(audioRecorder),
    [audioRecorder],
  );
  const speechToTextTransport = useMemo(
    () => createSpeechToTextTransport(request),
    [request],
  );
  const hasLiveSession = Boolean(accessToken);
  const mamaiTransport = useMemo(
    () => (hasLiveSession ? createMaMaiTransport(request, accessToken) : null),
    [accessToken, hasLiveSession, request],
  );

  useEffect(() => {
    markMaMaiRead();
  }, [markMaMaiRead]);

  useEffect(() => {
    if (!mamaiTransport) return;
    let cancelled = false;
    void (async () => {
      try {
        const history = await mamaiTransport.loadHistory();
        if (cancelled) return;
        setLiveMessages(history.items);
        if (history.quick_prompts.length > 0) {
          setLivePrompts(history.quick_prompts);
        }
      } catch {
        // Fall back quietly to prototype messages if backend history fails to load.
      }
    })();
    return () => {
      cancelled = true;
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

  const sendTextMessage = useCallback(
    async (rawText: string) => {
      const trimmed = rawText.trim();
      if (!trimmed || transcribing || sendingLive) return;

      if (!mamaiTransport) {
        sendMaMaiMessage(trimmed);
        requestAnimationFrame(() => {
          scrollRef.current?.scrollToEnd({ animated: true });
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
        scrollRef.current?.scrollToEnd({ animated: true });
      });

      try {
        const result = mamaiTransport.streamMessage
          ? await mamaiTransport.streamMessage(trimmed, {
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
                  scrollRef.current?.scrollToEnd({ animated: true });
                });
              },
            })
          : await mamaiTransport.sendMessage(trimmed);

        setLiveMessages((current) => {
          const base = current ?? [];
          const replaced = base.map((item) =>
            item.id === optimisticId ? result.user_message : item,
          );
          const hasUser = replaced.some(
            (item) => item.id === result.user_message.id,
          );
          const withUser = hasUser ? replaced : [...replaced, result.user_message];
          return [...withUser, result.assistant_message];
        });
        if (result.quick_prompts.length > 0) {
          setLivePrompts(result.quick_prompts);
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
          scrollRef.current?.scrollToEnd({ animated: true });
        });
      }
    },
    [mamaiTransport, sendMaMaiMessage, sendingLive, transcribing],
  );

  const send = useCallback(() => {
    if (!input.trim() || transcribing || sendingLive) return;
    const text = input;
    setInput('');
    void sendTextMessage(text);
  }, [input, sendTextMessage, sendingLive, transcribing]);

  const startNewTopic = useCallback(async () => {
    if (sendingLive) return;
    if (!mamaiTransport) {
      setLocalDividers((current) => [...current, mamaiMessages.length]);
      return;
    }
    setLiveError(null);
    try {
      const response = await mamaiTransport.startNewTopic();
      setLiveMessages((current) => [
        ...(current ?? []),
        response.divider_message,
      ]);
      if (response.quick_prompts.length > 0) {
        setLivePrompts(response.quick_prompts);
      }
      requestAnimationFrame(() => {
        scrollRef.current?.scrollToEnd({ animated: true });
      });
    } catch {
      setLiveError('暂时无法切换新话题，请稍后重试。');
    }
  }, [mamaiMessages.length, mamaiTransport, sendingLive]);

  const startVoice = useCallback(async (): Promise<boolean> => {
    setVoiceError(null);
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
      setRecordingDurationMs(
        status?.duration_ms ?? Date.now() - startedAtRef.current,
      );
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
          void sendTextMessage(text);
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
        <View style={styles.header}>
          <Pressable accessibilityLabel="返回" onPress={() => router.back()} style={styles.headerButton}>
            <Ionicons name="chevron-back" size={22} color={colors.ink} />
          </Pressable>
          <View style={styles.identity}>
            <View style={styles.mamaiAvatar}>
              <MaMaiAvatar size={44} />
              <View style={styles.onlineDot} />
            </View>
            <View>
              <Text style={styles.name}>麦麦</Text>
              <Text style={styles.meta}>你的私密关系助手</Text>
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="开始新话题"
            onPress={() => void startNewTopic()}
            style={({ pressed }) => [styles.newTopicPill, pressed && styles.pressed]}
          >
            <Ionicons name="refresh-outline" size={14} color={colors.lavenderDark} />
            <Text style={styles.newTopicPillText}>新话题</Text>
          </Pressable>
        </View>

        <View style={styles.privateBanner}>
          <Ionicons name="lock-closed-outline" size={15} color={colors.lavenderDark} />
          <Text style={styles.privateText}>
            这段聊天只对你自己可见，不会自动通知{partnerName}。
          </Text>
        </View>

        <ScrollView
          ref={(node) => {
            scrollRef.current = node as unknown as {
              scrollToEnd: (options?: { animated?: boolean }) => void;
            } | null;
          }}
          style={styles.flex}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.messages}
          showsVerticalScrollIndicator={false}
          onContentSizeChange={() =>
            scrollRef.current?.scrollToEnd({ animated: false })
          }
          onLayout={() =>
            scrollRef.current?.scrollToEnd({ animated: false })
          }
        >
          <Text style={styles.dayLabel}>今天</Text>
          {liveMessages !== null ? (
            <>
              {liveMessages.map((message) => {
                if (message.role === 'divider') {
                  return (
                    <View key={message.id} style={styles.dividerRow}>
                      <View style={styles.dividerLine} />
                      <Text style={styles.dividerText}>
                        {message.content || '开始新话题'}
                      </Text>
                      <View style={styles.dividerLine} />
                    </View>
                  );
                }
                const mine = message.role === 'user';
                const time = new Date(message.created_at).toLocaleTimeString(
                  'zh-CN',
                  {
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: false,
                  },
                );
                return (
                  <View
                    key={message.id}
                    style={[styles.messageRow, mine && styles.messageRowMine]}
                  >
                    {!mine ? (
                      <View style={styles.smallAvatar}>
                        <MaMaiAvatar size={30} />
                      </View>
                    ) : null}
                    <View
                      style={[
                        styles.bubble,
                        mine ? styles.myBubble : styles.mamaiBubble,
                      ]}
                    >
                      <Text
                        style={[
                          styles.messageText,
                          mine && styles.myMessageText,
                        ]}
                      >
                        {message.content}
                      </Text>
                    </View>
                    <Text style={styles.time}>{time}</Text>
                  </View>
                );
              })}
              {streamingReply !== null ? (
                <View style={styles.messageRow}>
                  <View style={styles.smallAvatar}>
                    <MaMaiAvatar size={30} />
                  </View>
                  <View style={[styles.bubble, styles.mamaiBubble]}>
                    {streamingReply ? (
                      <Text style={styles.messageText}>{streamingReply}</Text>
                    ) : (
                      <ActivityIndicator
                        size="small"
                        color={colors.lavenderDark}
                      />
                    )}
                  </View>
                </View>
              ) : null}
            </>
          ) : (
            mamaiMessages.map((message, index) => {
              const mine = message.author === 'me';
              const showDividerAfter = localDividers.includes(index + 1);
              return (
                <View key={message.id}>
                  <View
                    style={[styles.messageRow, mine && styles.messageRowMine]}
                  >
                    {!mine ? (
                      <View style={styles.smallAvatar}>
                        <MaMaiAvatar size={30} />
                      </View>
                    ) : null}
                    <View
                      style={[
                        styles.bubble,
                        mine ? styles.myBubble : styles.mamaiBubble,
                      ]}
                    >
                      <Text
                        style={[
                          styles.messageText,
                          mine && styles.myMessageText,
                        ]}
                      >
                        {message.text}
                      </Text>
                    </View>
                    <Text style={styles.time}>{message.time}</Text>
                  </View>
                  {showDividerAfter ? (
                    <View style={styles.dividerRow}>
                      <View style={styles.dividerLine} />
                      <Text style={styles.dividerText}>开始新话题</Text>
                      <View style={styles.dividerLine} />
                    </View>
                  ) : null}
                </View>
              );
            })
          )}
          <View style={styles.suggestions}>
            {livePrompts.map((suggestion) => (
              <Pressable
                key={suggestion}
                onPress={() => {
                  setVoiceMode(false);
                  setInput(suggestion);
                }}
                style={styles.suggestion}
              >
                <Text style={styles.suggestionText}>{suggestion}</Text>
              </Pressable>
            ))}
          </View>
        </ScrollView>

        <View
          style={[
            styles.composerDock,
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
                placeholderTextColor="rgba(102,99,126,0.54)"
                style={styles.input}
              />
            </View>
            {showVoiceBar ? (
              <>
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
                    color={voiceArmed || recording ? colors.white : colors.lavenderDark}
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
                <Pressable
                  accessibilityLabel="展开键盘"
                  accessibilityRole="button"
                  hitSlop={6}
                  onPress={() => {
                    pendingKeyboardFocusRef.current = true;
                    setVoiceMode(false);
                  }}
                  style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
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
                      <ActivityIndicator color={colors.white} size="small" />
                    ) : (
                      <Ionicons name="paper-plane" size={19} color={colors.white} />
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
                    }}
                    style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
                  >
                    <Ionicons name="mic-outline" size={22} color={colors.lavenderDark} />
                  </Pressable>
                )}
              </>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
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
            ? ['rgba(163,66,85,0)', 'rgba(163,66,85,0.22)', 'rgba(163,66,85,0.88)']
            : ['rgba(111,116,216,0)', 'rgba(111,116,216,0.24)', 'rgba(80,86,188,0.92)']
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
  header: {
    minHeight: 70,
    paddingHorizontal: spacing.x4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.66)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  newTopicPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.x3,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.78)',
  },
  newTopicPillText: {
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '600',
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
    backgroundColor: 'rgba(102,99,126,0.28)',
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
  },
  mamaiAvatar: {
    width: 44,
    height: 44,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  onlineDot: {
    position: 'absolute',
    right: 1,
    bottom: 1,
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: '#6DB38D',
    borderWidth: 2,
    borderColor: colors.white,
  },
  name: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    fontWeight: '700',
  },
  meta: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
  },
  privateBanner: {
    minHeight: 40,
    marginHorizontal: spacing.x5,
    borderRadius: 18,
    paddingHorizontal: spacing.x3,
    backgroundColor: 'rgba(238,237,255,0.82)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
  },
  privateText: {
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 10,
  },
  messages: {
    padding: spacing.x4,
    gap: spacing.x4,
    paddingBottom: spacing.x6,
  },
  dayLabel: {
    alignSelf: 'center',
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
  },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.x2,
  },
  messageRowMine: {
    justifyContent: 'flex-end',
  },
  smallAvatar: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bubble: {
    maxWidth: '76%',
    paddingHorizontal: spacing.x4,
    paddingVertical: spacing.x3,
    borderRadius: 20,
  },
  mamaiBubble: {
    backgroundColor: 'rgba(255,255,255,0.82)',
    borderBottomLeftRadius: 7,
  },
  myBubble: {
    backgroundColor: colors.lavender,
    borderBottomRightRadius: 7,
  },
  messageText: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 22,
  },
  myMessageText: {
    color: colors.white,
  },
  time: {
    alignSelf: 'flex-end',
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 9,
  },
  suggestions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.x2,
    marginTop: spacing.x2,
  },
  suggestion: {
    minHeight: 36,
    borderRadius: 18,
    paddingHorizontal: spacing.x3,
    backgroundColor: 'rgba(255,255,255,0.62)',
    justifyContent: 'center',
  },
  suggestionText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
  },
  composerDock: {
    backgroundColor: 'rgba(250,249,255,0.96)',
  },
  voiceError: {
    paddingHorizontal: spacing.x4,
    paddingTop: spacing.x2,
    color: colors.danger,
    fontFamily: fonts.body,
    fontSize: 10,
    textAlign: 'center',
  },
  composerShell: {
    minHeight: 58,
    marginHorizontal: spacing.x3,
    marginVertical: spacing.x2,
    paddingHorizontal: spacing.x2,
    paddingVertical: 6,
    borderRadius: 29,
    backgroundColor: colors.white,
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
    minHeight: 44,
    maxHeight: 108,
    borderRadius: 22,
    paddingHorizontal: spacing.x4,
    paddingVertical: Platform.OS === 'ios' ? 11 : 9,
    color: colors.ink,
    backgroundColor: 'transparent',
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 21,
  },
  iconButton: {
    width: 38,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  voiceHoldBar: {
    flex: 1,
    minHeight: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(241,239,255,0.9)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
  },
  voiceHoldBarActive: {
    backgroundColor: colors.lavender,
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
  sendButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.lavender,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.68,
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
    borderRadius: 28,
    paddingHorizontal: spacing.x5,
    backgroundColor: colors.lavenderDark,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x4,
  },
  recordingBubbleCancelling: {
    backgroundColor: colors.danger,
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
    backgroundColor: colors.white,
  },
  recordingDuration: {
    minWidth: 38,
    color: colors.white,
    fontFamily: fonts.body,
    fontSize: 16,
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
});
