import { Ionicons } from '@expo/vector-icons';
import {
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  type GestureResponderEvent,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Reanimated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { BilateralTranslation } from '@/api/mamai';
import type { AvatarKey } from '@/auth/types';
import { composerBottomPadding } from '@/components/keyboardOverlap';
import {
  AppKeyboardProvider,
  useRealtimeKeyboardState,
  useSmartKeyboardListShift,
} from '@/components/keyboardSync';
import { MaMaiAvatar, UserAvatar } from '@/components/UserAvatar';
import { MessageComposer } from '@/messages/components/MessageComposer';
import type { ComposerPanelMode } from '@/messages/composerStateMachine';
import type { RealtimeMessage } from '@/messages/transport';
import type { RecordedAudio, VoiceRecorder } from '@/privateVent/types';
import type { SpeechToTextTransport } from '@/speechToText/types';
import { fonts, radius, spacing, ThemeColors } from '@/theme';
import type { TimeMateTheme } from '@/theme/themeTokens';
import { useTheme } from '@/theme/ThemeContext';

function classifyLocalValence(
  rawText: string,
): 'warm_or_neutral' | 'tense_or_hurt' | 'harsh_or_blaming' {
  if (
    /(?:你总是|你每次都|天天|烦死了|随便你|算了|滚|敷衍|根本不管|受够了)/.test(
      rawText,
    )
  ) {
    return 'harsh_or_blaming';
  }
  if (/(?:委屈|难受|失落|生气|气死|不回|冷落|不在乎|烦|失望|难过|累)/.test(rawText)) {
    return 'tense_or_hurt';
  }
  return 'warm_or_neutral';
}

function localFallbackTranslate(rawText: string): BilateralTranslation {
  const valence = classifyLocalValence(rawText);
  if (valence === 'warm_or_neutral') {
    const snippet = rawText.trim().slice(0, 48) || '很想你';
    const isMissing = rawText.includes('想你');
    return {
      original: rawText,
      emotion_detected: '这句话本身很温暖真诚，表达着你想靠近对方的心意',
      gentle_draft: isMissing
        ? '突然好想你呀，真希望能立刻到你身边好好抱抱你。'
        : `跟你说哦，${snippet}，心里一直惦记着你呢。`,
      empathy_draft: isMissing
        ? '这会儿满脑子都是你，忙完了我们多说会儿话好不好？'
        : `${snippet}～等你有空了，我们慢慢聊会儿天吧。`,
      valence,
      gentle_label: '推荐版本一 · 更细腻温暖',
      empathy_label: '推荐版本二 · 更自然俏皮',
      can_send_original_directly: true,
    };
  }

  const cleaned = rawText
    .replace(/(?:你总是|你每次都|天天|烦死了|随便你|算了|滚)/g, '')
    .replace(/[!！?？]+/g, '')
    .trim();
  const snippet = cleaned.slice(0, 48) || '刚才发生的事';
  return {
    original: rawText,
    emotion_detected:
      '这段话里藏着憋住的委屈和期待落空，其实你是想被对方认真听见',
    gentle_draft: `我刚才心里其实有点着急和委屈（关于「${snippet}」），不是想指责你，只是希望我的感受能被认真看到。`,
    empathy_draft: `我知道你那边也许正忙或有压力，不过关于「${snippet}」我确实有点难受，等双方心稳一点时我们心平气和聊聊可以吗？`,
    valence,
    gentle_label: '推荐版本一 · 去刺留心意',
    empathy_label: '推荐版本二 · 共情软着陆',
    can_send_original_directly: false,
  };
}

interface BilateralCommunicationModalProps {
  visible: boolean;
  mode?: 'solo' | 'invited';
  onClose: () => void;
  currentUserId: string;
  currentUserAvatarKey?: AvatarKey;
  currentUserAvatarUrl?: string | null;
  partnerName: string;
  partnerAvatarKey?: AvatarKey;
  partnerAvatarUrl?: string | null;
  messages: RealtimeMessage[];
  translateBilateral?: (
    content: string,
    vocalEmotion?: string | null,
  ) => Promise<BilateralTranslation>;
  voiceRecorder?: VoiceRecorder;
  speechToTextTransport?: SpeechToTextTransport;
  onSendMessage: (content: string, mode: 'recommended' | 'edited' | 'original') => Promise<void>;
  onSendVoiceMessage?: (audio: RecordedAudio) => Promise<void>;
}

export function BilateralCommunicationModal(
  props: BilateralCommunicationModalProps,
) {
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
      animationType="slide"
      onRequestClose={handleRequestClose}
    >
      <AppKeyboardProvider>
        <BilateralCommunicationContent
          {...props}
          composerDismissSignal={composerDismissSignal}
          setComposerDismissSignal={setComposerDismissSignal}
          composerModeRef={composerModeRef}
        />
      </AppKeyboardProvider>
    </Modal>
  );
}

interface BilateralCommunicationContentProps
  extends BilateralCommunicationModalProps {
  composerDismissSignal: number;
  setComposerDismissSignal: Dispatch<SetStateAction<number>>;
  composerModeRef: MutableRefObject<ComposerPanelMode>;
}

function BilateralCommunicationContent({
  visible,
  mode = 'invited',
  onClose,
  currentUserId,
  currentUserAvatarKey,
  currentUserAvatarUrl,
  partnerName,
  partnerAvatarKey,
  partnerAvatarUrl,
  messages,
  translateBilateral,
  voiceRecorder,
  speechToTextTransport,
  onSendMessage,
  onSendVoiceMessage,
  composerDismissSignal,
  setComposerDismissSignal,
  composerModeRef,
}: BilateralCommunicationContentProps) {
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
  const [draftInput, setDraftInput] = useState('');
  const [draftVocalEmotion, setDraftVocalEmotion] = useState<string | null>(null);
  const [translating, setTranslating] = useState(false);
  const [sending, setSending] = useState(false);
  const [translation, setTranslation] = useState<BilateralTranslation | null>(null);
  const [editingDraft, setEditingDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [composerMode, setComposerMode] = useState<ComposerPanelMode>('none');
  const [recordingVoice, setRecordingVoice] = useState(false);
  const [recordingDurationMs, setRecordingDurationMs] = useState(0);
  const [recordingMetering, setRecordingMetering] = useState(-45);
  const [pendingVoiceCoaching, setPendingVoiceCoaching] = useState<{
    audio: RecordedAudio;
    translation: BilateralTranslation;
  } | null>(null);
  const recordingRef = useRef(false);
  const startedAtRef = useRef<number | null>(null);
  const durationIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const listTouchStartRef = useRef<{ x: number; y: number } | null>(null);
  const scrollRef = useRef<{
    scrollToEnd: (options?: { animated?: boolean }) => void;
  } | null>(null);

  useEffect(() => {
    composerModeRef.current = composerMode;
  }, [composerMode, composerModeRef]);

  useEffect(
    () => () => {
      if (durationIntervalRef.current) {
        clearInterval(durationIntervalRef.current);
      }
    },
    [],
  );

  const bilateralMessages = messages.filter(
    (item) =>
      !item.recalled_at &&
      item.metadata?.bilateral_kind !== 'invite' &&
      item.metadata?.bilateral_kind !== 'accept',
  );

  useEffect(() => {
    if (!visible) return;
    requestAnimationFrame(() => {
      scrollRef.current?.scrollToEnd({ animated: false });
    });
  }, [visible, bilateralMessages.length]);

  const handleRequestRelay = async () => {
    const trimmed = draftInput.trim();
    if (!trimmed || translating || sending) return;
    setTranslating(true);
    setError(null);
    setEditingDraft(null);
    try {
      const result = translateBilateral
        ? await translateBilateral(trimmed, draftVocalEmotion)
        : localFallbackTranslate(trimmed);
      setTranslation(result);
    } catch {
      setTranslation(localFallbackTranslate(trimmed));
    } finally {
      setTranslating(false);
    }
  };

  const handleConfirmSend = async (
    text: string,
    sendMode: 'recommended' | 'edited' | 'original',
  ) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setSending(true);
    setError(null);
    try {
      await onSendMessage(trimmed, sendMode);
      setDraftInput('');
      setDraftVocalEmotion(null);
      setTranslation(null);
      setEditingDraft(null);
      if (pendingVoiceCoaching) {
        await voiceRecorder?.discard(pendingVoiceCoaching.audio).catch(() => undefined);
        setPendingVoiceCoaching(null);
      }
      requestAnimationFrame(() => {
        scrollRef.current?.scrollToEnd({ animated: true });
      });
    } catch {
      setError('这条话没有发出去，请稍后再试');
    } finally {
      setSending(false);
    }
  };

  const handleSendPendingVoice = async () => {
    if (!pendingVoiceCoaching || !onSendVoiceMessage || sending) return;
    setSending(true);
    setError(null);
    try {
      await onSendVoiceMessage(pendingVoiceCoaching.audio);
      await voiceRecorder?.discard(pendingVoiceCoaching.audio).catch(() => undefined);
      setPendingVoiceCoaching(null);
      requestAnimationFrame(() => {
        scrollRef.current?.scrollToEnd({ animated: true });
      });
    } catch {
      setError('语音没有发出去，请稍后再试');
    } finally {
      setSending(false);
    }
  };

  const handleDiscardPendingVoice = async () => {
    if (!pendingVoiceCoaching) return;
    await voiceRecorder?.discard(pendingVoiceCoaching.audio).catch(() => undefined);
    setPendingVoiceCoaching(null);
  };

  const startBilateralVoice = useCallback(async (): Promise<boolean> => {
    if (!voiceRecorder || !speechToTextTransport || translating || sending) {
      return false;
    }
    setError(null);
    const granted = await voiceRecorder.requestPermission();
    if (!granted) {
      setError('需要麦克风权限才能发送语音');
      return false;
    }
    try {
      await voiceRecorder.start();
      recordingRef.current = true;
      startedAtRef.current = Date.now();
      setRecordingVoice(true);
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
    } catch {
      setError('录音启动失败，请重试');
      return false;
    }
  }, [sending, speechToTextTransport, translating, voiceRecorder]);

  const finishBilateralVoice = useCallback(
    async (action: 'send' | 'cancel' | 'transcribe') => {
      if (!recordingRef.current || !voiceRecorder) return;
      recordingRef.current = false;
      if (durationIntervalRef.current) {
        clearInterval(durationIntervalRef.current);
        durationIntervalRef.current = null;
      }
      setRecordingVoice(false);
      const elapsed = startedAtRef.current ? Date.now() - startedAtRef.current : 0;
      startedAtRef.current = null;
      setRecordingDurationMs(0);
      setRecordingMetering(-45);
      if (action === 'cancel') {
        await voiceRecorder.cancel().catch(() => undefined);
        return;
      }
      let audio: RecordedAudio;
      try {
        audio = await voiceRecorder.stop();
      } catch {
        setError('录音没有保存成功，请重试');
        return;
      }
      const effectiveDurationMs = Math.max(audio.duration_ms, elapsed);
      if (effectiveDurationMs < 600) {
        await voiceRecorder.discard(audio).catch(() => undefined);
        setError('说话时间太短');
        return;
      }
      if (!speechToTextTransport) {
        await voiceRecorder.discard(audio).catch(() => undefined);
        return;
      }
      const normalizedAudio: RecordedAudio = {
        ...audio,
        duration_ms: effectiveDurationMs,
      };
      setTranslating(true);
      setError(null);
      try {
        const stt = await speechToTextTransport.transcribe(
          normalizedAudio,
          () => undefined,
        );
        const transcript = stt.transcript.trim();
        const vocalEmotion = stt.vocal_emotion ?? null;
        if (action === 'transcribe') {
          await voiceRecorder.discard(normalizedAudio).catch(() => undefined);
          if (transcript) {
            setDraftInput(transcript);
            setDraftVocalEmotion(vocalEmotion);
          }
          return;
        }
        // Direct voice: analyze & provide gentle improvement suggestions before sending
        if (!transcript) {
          await voiceRecorder.discard(normalizedAudio).catch(() => undefined);
          setError('没能听清这段语音，请再试一次');
          return;
        }
        const coaching = translateBilateral
          ? await translateBilateral(transcript, vocalEmotion).catch(() =>
              localFallbackTranslate(transcript),
            )
          : localFallbackTranslate(transcript);
        setTranslation(null);
        setPendingVoiceCoaching({
          audio: normalizedAudio,
          translation: coaching,
        });
      } catch {
        await voiceRecorder.discard(normalizedAudio).catch(() => undefined);
        setError('语音处理暂时失败，请重试');
      } finally {
        setTranslating(false);
      }
    },
    [speechToTextTransport, translateBilateral, voiceRecorder],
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
    <View
      testID="bilateral-modal-container"
      accessibilityLabel="双边沟通界面"
      style={[
        styles.container,
        {
          paddingTop: Math.max(insets.top + 8, 20),
          paddingBottom: composerBottomPadding(insets.bottom),
        },
      ]}
    >
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <MaMaiAvatar size={36} />
            <View style={styles.headerCopy}>
              <Text style={styles.title}>
                {mode === 'solo' ? '麦麦温和表达' : '麦麦双边温和沟通'}
              </Text>
              <Text numberOfLines={1} style={styles.subtitle}>
                {mode === 'solo'
                  ? '自己先用 · 帮把刺去掉、留住真实心意'
                  : '双方同行 · 帮你们把刺去掉、留住心意'}
              </Text>
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="结束双边沟通"
            onPress={onClose}
            style={({ pressed }) => [styles.endButton, pressed && styles.pressed]}
          >
            <Text style={styles.endButtonText}>结束双边沟通</Text>
          </Pressable>
        </View>

        <View style={styles.noticeBar}>
          <Ionicons name="shield-checkmark-outline" size={14} color={themeColors.amberAccentText} />
          <Text style={styles.noticeText}>
            发送前会由你亲自确认：按麦麦推荐、修改后发送，或坚持原话
          </Text>
        </View>

        <Reanimated.View style={[styles.list, listShiftStyle]}>
        <ScrollView
          testID="bilateral-chat-list"
          ref={(node) => {
            scrollRef.current = node as unknown as {
              scrollToEnd: (options?: { animated?: boolean }) => void;
            } | null;
          }}
          style={styles.list}
          contentContainerStyle={styles.listContent}
          onLayout={onListLayout}
          onContentSizeChange={onListContentSizeChange}
          onTouchStart={handleListTouchStart}
          onTouchEnd={handleListTouchEnd}
          onScrollBeginDrag={handleListScrollBeginDrag}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {bilateralMessages.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>
                {mode === 'solo' ? '麦麦已就位，先由你慢慢写或说' : '麦麦已就位，双方都在这里'}
              </Text>
              <Text style={styles.emptyBody}>
                有委屈或气话先写进或说进下方输入框，麦麦会先帮你温和整理，再由你决定怎么发给 {partnerName}
              </Text>
            </View>
          ) : (
            bilateralMessages.map((item) => {
              const mine = item.sender_id === currentUserId;
              return (
                <View
                  key={item.id}
                  onLayout={(e) =>
                    reportItemHeight(item.id, e.nativeEvent.layout.height)
                  }
                  style={[styles.msgRow, mine && styles.msgRowMine]}
                >
                  {!mine ? (
                    <UserAvatar
                      avatarKey={partnerAvatarKey}
                      avatarUrl={partnerAvatarUrl}
                      size={34}
                    />
                  ) : null}
                  <View
                    style={[
                      styles.msgBubble,
                      mine ? styles.msgBubbleMine : styles.msgBubblePartner,
                    ]}
                  >
                    <Text style={styles.msgText}>
                      {item.content || (item.message_type === 'voice' ? '[语音消息]' : '[附件消息]')}
                    </Text>
                  </View>
                  {mine ? (
                    <UserAvatar
                      avatarKey={currentUserAvatarKey}
                      avatarUrl={currentUserAvatarUrl}
                      size={34}
                    />
                  ) : null}
                </View>
              );
            })
          )}
        </ScrollView>
        </Reanimated.View>

        <Reanimated.View style={composerShiftStyle}>
        {pendingVoiceCoaching ? (
          <View
            accessibilityLabel="麦麦语音表达建议卡"
            style={styles.confirmCard}
          >
            <View style={styles.confirmHeader}>
              <Text style={styles.confirmTitle}>麦麦听完这段语音的小建议</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="关闭语音建议卡"
                onPress={() => void handleDiscardPendingVoice()}
              >
                <Ionicons name="close" size={18} color={themeColors.inkSoft} />
              </Pressable>
            </View>
            <Text style={styles.emotionSummary}>
              {pendingVoiceCoaching.translation.emotion_detected}
            </Text>
            <View style={styles.draftOptionCard}>
              <Text style={styles.draftOptionLabel}>
                {pendingVoiceCoaching.translation.gentle_label ?? '建议换一种更温和的说法'}
              </Text>
              <Text style={styles.draftOptionText}>
                {pendingVoiceCoaching.translation.gentle_draft}
              </Text>
            </View>
            <View style={styles.draftBtnRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="重新录制语音"
                disabled={sending}
                onPress={() => void handleDiscardPendingVoice()}
                style={styles.secondaryBtn}
              >
                <Text style={styles.secondaryBtnText}>重新录制语音</Text>
              </Pressable>
              {onSendVoiceMessage ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="直接发送原语音"
                  disabled={sending}
                  onPress={() => void handleSendPendingVoice()}
                  style={styles.primaryBtn}
                >
                  <Text style={styles.primaryBtnText}>直接发送原语音</Text>
                </Pressable>
              ) : null}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="改发麦麦推荐文字"
              disabled={sending}
              onPress={() =>
                void handleConfirmSend(
                  pendingVoiceCoaching.translation.gentle_draft,
                  'recommended',
                )
              }
              style={styles.rawBtn}
            >
              <Text style={styles.rawBtnText}>改发麦麦推荐文字</Text>
            </Pressable>
          </View>
        ) : null}

        {translation ? (
          <View
            accessibilityLabel="麦麦传话确认卡"
            style={styles.confirmCard}
          >
            <View style={styles.confirmHeader}>
              <Text style={styles.confirmTitle}>麦麦帮你听见了底下的感受</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="取消传话确认"
                onPress={() => {
                  setTranslation(null);
                  setEditingDraft(null);
                }}
              >
                <Ionicons name="close" size={18} color={themeColors.inkSoft} />
              </Pressable>
            </View>
            <Text style={styles.emotionSummary}>{translation.emotion_detected}</Text>
            {translation.can_send_original_directly ? (
              <Text style={styles.warmHint}>
                这句话本身已经很温暖，可以直接发送原话，或选一版更细腻的表达
              </Text>
            ) : null}

            {editingDraft !== null ? (
              <View style={styles.editSection}>
                <TextInput
                  accessibilityLabel="编辑传话内容"
                  multiline
                  value={editingDraft}
                  onChangeText={setEditingDraft}
                  style={styles.editInput}
                />
                <View style={styles.confirmActionRow}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="返回推荐选项"
                    onPress={() => setEditingDraft(null)}
                    style={styles.secondaryBtn}
                  >
                    <Text style={styles.secondaryBtnText}>返回选项</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="确认发送修改版"
                    disabled={sending || !editingDraft.trim()}
                    onPress={() => void handleConfirmSend(editingDraft, 'edited')}
                    style={styles.primaryBtn}
                  >
                    <Text style={styles.primaryBtnText}>确认发送修改版</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <>
                <View style={styles.draftOptionCard}>
                  <Text style={styles.draftOptionLabel}>
                    {translation.gentle_label ?? '推荐版本一 · 去刺留心意'}
                  </Text>
                  <Text style={styles.draftOptionText}>
                    {translation.gentle_draft}
                  </Text>
                  <View style={styles.draftBtnRow}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="按麦麦推荐发送"
                      disabled={sending}
                      onPress={() =>
                        void handleConfirmSend(translation.gentle_draft, 'recommended')
                      }
                      style={styles.primaryBtn}
                    >
                      <Text style={styles.primaryBtnText}>按麦麦推荐发送</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="修改麦麦推荐"
                      onPress={() => setEditingDraft(translation.gentle_draft)}
                      style={styles.secondaryBtn}
                    >
                      <Text style={styles.secondaryBtnText}>修改后发送</Text>
                    </Pressable>
                  </View>
                </View>

                <View style={styles.draftOptionCard}>
                  <Text style={styles.draftOptionLabel}>
                    {translation.empathy_label ?? '推荐版本二 · 共情软着陆'}
                  </Text>
                  <Text style={styles.draftOptionText}>
                    {translation.empathy_draft}
                  </Text>
                  <View style={styles.draftBtnRow}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="发送推荐版本二"
                      disabled={sending}
                      onPress={() =>
                        void handleConfirmSend(translation.empathy_draft, 'recommended')
                      }
                      style={styles.primaryBtn}
                    >
                      <Text style={styles.primaryBtnText}>按此版发送</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="修改版本二"
                      onPress={() => setEditingDraft(translation.empathy_draft)}
                      style={styles.secondaryBtn}
                    >
                      <Text style={styles.secondaryBtnText}>修改后发送</Text>
                    </Pressable>
                  </View>
                </View>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="坚持发送原话"
                  disabled={sending}
                  onPress={() =>
                    void handleConfirmSend(translation.original, 'original')
                  }
                  style={styles.rawBtn}
                >
                  <Text style={styles.rawBtnText}>坚持发送原话</Text>
                </Pressable>
              </>
            )}
          </View>
        ) : null}

        {error ? (
          <Text accessibilityRole="alert" style={styles.errorText}>
            {error}
          </Text>
        ) : null}

        {/* P5：输入栏贴底融合底色 + 0.5px 分割线（MessageComposer 根容器已透明）。 */}
        <View style={styles.composerDock}>
        <MessageComposer
          value={draftInput}
          onChangeText={(nextText) => {
            setDraftInput(nextText);
            if (!nextText.trim()) setDraftVocalEmotion(null);
          }}
          onSend={() => void handleRequestRelay()}
          onVoiceStart={startBilateralVoice}
          onVoiceRelease={() => void finishBilateralVoice('send')}
          onVoiceCancel={() => void finishBilateralVoice('cancel')}
          onVoiceTranscribe={() => void finishBilateralVoice('transcribe')}
          recording={recordingVoice}
          recordingDurationMs={recordingDurationMs}
          recordingMetering={recordingMetering}
          uploading={translating || sending}
          capabilities={{
            voice: Boolean(voiceRecorder && speechToTextTransport),
            emoji: false,
            toolbar: false,
          }}
          voiceGestureMode="three_zone"
          placeholder=""
          inputAccessibilityLabel="双边沟通输入框"
          voiceReleaseHint="松手获取建议"
          renderPrimaryAction={({ disabled, onSend }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="请麦麦整理"
              disabled={disabled}
              onPress={onSend}
              style={[styles.relayBtn, disabled && styles.disabledBtn]}
            >
              {translating ? (
                <ActivityIndicator size="small" color={themeColors.amberOn} />
              ) : (
                <Text style={styles.relayBtnText}>请麦麦整理</Text>
              )}
            </Pressable>
          )}
          externalImeHeight={imeHeight}
          externalImeProgress={imeProgress}
          dismissSignal={composerDismissSignal}
          onModeChange={setComposerMode}
        />
        </View>
        </Reanimated.View>
      </View>
  );
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function createStyles(themeColors: ThemeColors, theme: TimeMateTheme) {
  return StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: themeColors.desk,
    paddingHorizontal: spacing.x4,
    gap: spacing.x3,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.x2,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
    flex: 1,
  },
  headerCopy: {
    flex: 1,
    gap: 2,
  },
  title: {
    color: themeColors.ink,
    fontFamily: fonts.display,
    fontSize: 17,
    fontWeight: '700',
  },
  subtitle: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
  },
  endButton: {
    paddingHorizontal: spacing.x3,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: themeColors.glassSurface,
    borderWidth: 1,
    borderColor: themeColors.glassBorder,
  },
  endButtonText: {
    color: themeColors.amberAccentText,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '600',
  },
  noticeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
    paddingHorizontal: spacing.x3,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: themeColors.glassSurface,
    borderWidth: 1,
    borderColor: themeColors.glassBorder,
  },
  noticeText: {
    flex: 1,
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
  },
  list: {
    flex: 1,
  },
  listContent: {
    gap: spacing.x3,
    paddingVertical: spacing.x2,
  },
  emptyCard: {
    padding: spacing.x4,
    borderRadius: 18,
    backgroundColor: themeColors.glassSurface,
    borderWidth: 1,
    borderColor: themeColors.glassBorder,
    gap: spacing.x2,
  },
  emptyTitle: {
    color: themeColors.amberAccentText,
    fontFamily: fonts.display,
    fontSize: 15,
    fontWeight: '700',
  },
  emptyBody: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 19,
  },
  msgRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.x2,
  },
  msgRowMine: {
    justifyContent: 'flex-end',
  },
  msgBubble: {
    maxWidth: '83%',
    borderRadius: 16,
    paddingHorizontal: spacing.x3,
    paddingVertical: 9,
    gap: 4,
  },
  msgBubblePartner: {
    // P5：对方气泡与私聊页同规。旧 glassBubblePartner（深 0.76 浅底 /
    // 浅 0.88）偏透偏亮，改用 token bubbleOther；边用 border.subtle。
    backgroundColor: theme.surface.bubbleOther,
    borderWidth: 1,
    borderColor: theme.border.subtle,
  },
  msgBubbleMine: {
    // P5：我方气泡与私聊页同规。旧 glassBubbleMine 只是 0.20–0.22 的
    // 淡琥珀 wash，改用 token bubbleSelf + 细金边 bubbleSelf。
    backgroundColor: theme.surface.bubbleSelf,
    borderWidth: 1,
    borderColor: theme.border.bubbleSelf,
  },
  relayBadge: {
    color: themeColors.amberAccentText,
    fontFamily: fonts.body,
    fontSize: 10,
    fontWeight: '700',
  },
  msgText: {
    color: theme.text.primary,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
  },
  composerDock: {
    // P5：输入栏贴底融合（spec 85%–92%，取 88%，与私聊页 composerLayer 一致），
    // 上方仅留 0.5px 极细暖色分割线。
    backgroundColor: hexToRgba(theme.bg.baseGradient[1], 0.88),
    borderTopWidth: 0.5,
    borderTopColor: theme.border.subtle,
  },
  confirmCard: {
    padding: spacing.x3,
    borderRadius: 18,
    backgroundColor: themeColors.glassSurfaceStrong,
    borderWidth: 1,
    borderColor: 'rgba(233, 185, 127, 0.38)',
    gap: spacing.x2,
  },
  confirmHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  confirmTitle: {
    color: themeColors.amberAccentText,
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '700',
  },
  emotionSummary: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 17,
  },
  warmHint: {
    color: themeColors.amberAccentText,
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 16,
  },
  draftOptionCard: {
    padding: spacing.x2,
    borderRadius: 12,
    backgroundColor: themeColors.surfaceRaised,
    borderWidth: 1,
    borderColor: themeColors.warmBorder,
    gap: 6,
  },
  draftOptionLabel: {
    color: themeColors.amberAccentText,
    fontFamily: fonts.body,
    fontSize: 10,
    fontWeight: '700',
  },
  draftOptionText: {
    color: themeColors.ink,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
  },
  draftBtnRow: {
    flexDirection: 'row',
    gap: spacing.x2,
  },
  editSection: {
    gap: spacing.x2,
  },
  editInput: {
    minHeight: 72,
    borderRadius: 12,
    backgroundColor: themeColors.surfaceRaised,
    borderWidth: 1,
    borderColor: themeColors.warmBorder,
    paddingHorizontal: spacing.x3,
    paddingVertical: 8,
    color: themeColors.ink,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
  },
  confirmActionRow: {
    flexDirection: 'row',
    gap: spacing.x2,
  },
  primaryBtn: {
    flex: 1,
    minHeight: 34,
    borderRadius: 10,
    backgroundColor: themeColors.amber,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.x2,
  },
  primaryBtnText: {
    color: themeColors.amberOn,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
  },
  secondaryBtn: {
    minHeight: 34,
    borderRadius: 10,
    backgroundColor: themeColors.glassSurface,
    borderWidth: 1,
    borderColor: themeColors.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.x3,
  },
  secondaryBtnText: {
    color: themeColors.ink,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '600',
  },
  rawBtn: {
    alignSelf: 'center',
    paddingVertical: 6,
    paddingHorizontal: spacing.x3,
  },
  rawBtnText: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
    textDecorationLine: 'underline',
  },
  errorText: {
    color: themeColors.danger,
    fontFamily: fonts.body,
    fontSize: 11,
    textAlign: 'center',
  },
  relayBtn: {
    height: 44,
    borderRadius: 15,
    backgroundColor: themeColors.amber,
    paddingHorizontal: spacing.x3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  relayBtnText: {
    color: themeColors.amberOn,
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '700',
  },
  disabledBtn: {
    opacity: 0.45,
  },
  pressed: {
    opacity: 0.78,
  },
});
}
