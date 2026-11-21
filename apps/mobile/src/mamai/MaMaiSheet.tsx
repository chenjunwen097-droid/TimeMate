import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type {
  ConflictAnalysisRecord,
  MaMaiApiMessage,
  MaMaiTransport,
} from '@/api/mamai';
import {
  manualKeyboardPadding,
  useKeyboardMetrics,
} from '@/components/keyboardOverlap';
import { MaMaiAvatar } from '@/components/UserAvatar';
import { MaMaiPreferencesPanel } from '@/mamai/MaMaiPreferencesPanel';
import type { RealtimeMessage } from '@/messages/transport';
import type {
  PrivateDraftKey,
  PrivateReflection,
  PrivateVentTransport,
} from '@/privateVent/types';
import { colors, fonts, radius, spacing } from '@/theme';

type SheetTab = 'chat' | 'vent' | 'memories';

const ANCHORED_PROMPTS = [
  '帮我听出 TA 可能的需要',
  '给我一句不带刺的回复',
  '我有点委屈，想先跟你吐槽',
];

const GENERAL_PROMPTS = [
  '刚聊得有点卡，帮我理一理',
  '有句话不知道怎么跟 TA 开口',
  '只是想找你聊聊今天的心情',
];

const VENT_DRAFT_OPTIONS: { key: PrivateDraftKey; label: string }[] = [
  { key: 'emotion_only', label: '只说心情' },
  { key: 'need_minimal', label: '说需要' },
  { key: 'original', label: '说完整' },
];

const VENT_INSIGHTS: {
  key: keyof PrivateReflection['analysis'];
  title: string;
}[] = [
  { key: 'surface_emotion', title: '表层情绪' },
  { key: 'triggering_event', title: '触发事件' },
  { key: 'possible_need', title: '可能的需要' },
  { key: 'desired_response', title: '期望的回应' },
];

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
  onPutInComposer: (text: string) => void;
}

export function MaMaiSheet({
  visible,
  onClose,
  selectedMessage = null,
  onClearSelectedMessage,
  partnerName = '伴侣',
  mamaiTransport,
  privateVentTransport,
  onPutInComposer,
}: MaMaiSheetProps) {
  const insets = useSafeAreaInsets();
  const keyboardMetrics = useKeyboardMetrics();
  const keyboardPadding = manualKeyboardPadding(
    Platform.OS,
    keyboardMetrics.visible,
    keyboardMetrics.height,
  );

  const [tab, setTab] = useState<SheetTab>('chat');
  const [messages, setMessages] = useState<MaMaiApiMessage[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [serverPrompts, setServerPrompts] = useState<string[] | null>(null);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [streamingText, setStreamingText] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);

  const [ventInput, setVentInput] = useState('');
  const [ventLoading, setVentLoading] = useState(false);
  const [ventError, setVentError] = useState<string | null>(null);
  const [ventReflection, setVentReflection] = useState<PrivateReflection | null>(null);
  const [ventDrafts, setVentDrafts] = useState<PrivateReflection['drafts'] | null>(null);
  const [selectedVentDraft, setSelectedVentDraft] =
    useState<PrivateDraftKey>('need_minimal');
  const [analysisByMessageId, setAnalysisByMessageId] = useState<
    Record<string, ConflictAnalysisRecord>
  >({});
  const [analyzingMessageId, setAnalyzingMessageId] = useState<string | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const showMemoriesTab = Boolean(
    mamaiTransport?.listMemories || mamaiTransport?.getMonitoringConsent,
  );

  const scrollRef = useRef<{
    scrollToEnd: (options?: { animated?: boolean }) => void;
  } | null>(null);

  const quickPrompts = selectedMessage
    ? ANCHORED_PROMPTS
    : serverPrompts && serverPrompts.length > 0
      ? serverPrompts
      : GENERAL_PROMPTS;

  const handleClose = useCallback(() => {
    setTab('chat');
    setChatError(null);
    onClose();
  }, [onClose]);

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
        setMessages(data.items);
        if (data.quick_prompts.length > 0) {
          setServerPrompts(data.quick_prompts);
        }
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
  }, [mamaiTransport, visible]);

  const scrollToEnd = () => {
    requestAnimationFrame(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    });
  };

  const handleSendChat = async (overrideText?: string) => {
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
      const localDraft = trimmed.includes('回复') || trimmed.includes('开口')
        ? '我看到你发的消息了，这件事我有点在意，方便的时候我们可以慢慢聊聊吗？'
        : null;
      const localReply: MaMaiApiMessage = {
        id: nextLocalMessageId('local-ai'),
        episode_id: 'local',
        role: 'assistant',
        content: localDraft
          ? `我先帮你把情绪顺一顺，如果想回复对方，可以试试这样开口：「${localDraft}」`
          : '我听见你了。先不用急着整理成体面的答案，愿意多说说让你最在意的那一点吗？',
        suggested_draft: localDraft,
        quick_prompts: selectedMessage ? ANCHORED_PROMPTS : GENERAL_PROMPTS,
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
      setServerPrompts(
        res.quick_prompts.length > 0 ? res.quick_prompts : null,
      );
      scrollToEnd();
    } catch {
      setChatError('暂时无法切换新话题，请稍后重试。');
    }
  };

  const handleSubmitVent = async () => {
    if (!privateVentTransport || !ventInput.trim() || ventLoading) return;
    setVentLoading(true);
    setVentError(null);
    try {
      const created = await privateVentTransport.createReflection(ventInput.trim());
      setVentReflection(created);
      setVentDrafts(created.drafts);
      setSelectedVentDraft('need_minimal');
    } catch {
      setVentError('暂时无法整理这段感受，请稍后重试。');
    } finally {
      setVentLoading(false);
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

  const showIcebreakerChips =
    Boolean(selectedMessage) ||
    messages.length === 0 ||
    messages[messages.length - 1]?.role === 'divider';

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={handleClose}
    >
      <View style={styles.modalRoot}>
        <Pressable
          accessibilityLabel="关闭麦麦弹层"
          onPress={handleClose}
          style={styles.backdrop}
        />
        <View
          style={[
            styles.sheet,
            {
              paddingBottom: keyboardMetrics.visible
                ? keyboardPadding + spacing.x2
                : Math.max(insets.bottom + 12, 18),
            },
          ]}
        >
          <View style={styles.handle} />

          <View style={styles.header}>
            <View style={styles.identity}>
              <MaMaiAvatar size={36} />
              <View>
                <Text style={styles.title}>麦麦</Text>
                <Text style={styles.subtitle}>
                  只对你自己可见 · 不会替你发给{partnerName}
                </Text>
              </View>
            </View>
            <View style={styles.headerActions}>
              {tab === 'chat' ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="开始新话题"
                  onPress={() => void handleNewTopic()}
                  style={styles.newTopicButton}
                >
                  <Ionicons
                    name="refresh-outline"
                    size={14}
                    color={colors.lavenderDark}
                  />
                  <Text style={styles.newTopicText}>新话题</Text>
                </Pressable>
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="关闭麦麦"
                onPress={handleClose}
                style={styles.closeButton}
              >
                <Ionicons name="close" size={20} color={colors.inkSoft} />
              </Pressable>
            </View>
          </View>

          {privateVentTransport || showMemoriesTab ? (
            <View style={styles.tabRow}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setTab('chat')}
                style={[styles.tabPill, tab === 'chat' && styles.tabPillActive]}
              >
                <Text
                  style={[
                    styles.tabLabel,
                    tab === 'chat' && styles.tabLabelActive,
                  ]}
                >
                  跟麦麦聊
                </Text>
              </Pressable>
              {privateVentTransport ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setTab('vent')}
                  style={[styles.tabPill, tab === 'vent' && styles.tabPillActive]}
                >
                  <Text
                    style={[
                      styles.tabLabel,
                      tab === 'vent' && styles.tabLabelActive,
                    ]}
                  >
                    私密梳理
                  </Text>
                </Pressable>
              ) : null}
              {showMemoriesTab ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setTab('memories')}
                  style={[
                    styles.tabPill,
                    tab === 'memories' && styles.tabPillActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.tabLabel,
                      tab === 'memories' && styles.tabLabelActive,
                    ]}
                  >
                    偏好
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {tab === 'chat' ? (
            <View style={styles.body}>
              {selectedMessage ? (
                <View style={styles.anchorBanner}>
                  <Ionicons
                    name="chatbox-ellipses-outline"
                    size={15}
                    color={colors.lavenderDark}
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
                      <Ionicons
                        name="close-circle"
                        size={16}
                        color={colors.inkSoft}
                      />
                    </Pressable>
                  ) : null}
                </View>
              ) : null}

              <ScrollView
                ref={(node) => {
                  scrollRef.current = node as unknown as {
                    scrollToEnd: (options?: { animated?: boolean }) => void;
                  } | null;
                }}
                style={styles.scrollArea}
                contentContainerStyle={styles.messagesContainer}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                {loadingHistory ? (
                  <View style={styles.loadingRow}>
                    <ActivityIndicator size="small" color={colors.lavender} />
                    <Text style={styles.loadingText}>正在打开私密记录…</Text>
                  </View>
                ) : null}

                {!loadingHistory && messages.length === 0 ? (
                  <View style={styles.openerCard}>
                    <Text style={styles.openerText}>
                      {selectedMessage
                        ? '我陪你一起看看这句消息。你可以先点下面一个念头，或者直接说说你现在的感受。'
                        : '这里是只属于你的私密空间。无论是想先顺一顺心情，还是想找一句温和不刺人的表达，我都在。'}
                    </Text>
                  </View>
                ) : null}

                {messages.map((item) => {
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
                            name={
                              isStateCard
                                ? 'pulse-outline'
                                : 'heart-outline'
                            }
                            size={15}
                            color={colors.lavenderDark}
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
                            onPress={() =>
                              void handleRequestConflictAnalysis(item)
                            }
                            style={styles.fillComposerButton}
                          >
                            {analyzingMessageId === item.id ? (
                              <ActivityIndicator
                                size="small"
                                color={colors.white}
                              />
                            ) : (
                              <Text style={styles.fillComposerText}>
                                请麦麦帮我梳理
                              </Text>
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
                                    analysisRecord.analysis
                                      .requester_perspective.underlying_need
                                  }
                                </Text>
                                <Text style={styles.analysisDetail}>
                                  {partnerName}那边：
                                  {
                                    analysisRecord.analysis.partner_perspective
                                      .underlying_need
                                  }
                                </Text>
                                {analysisRecord.analysis.recommendations.map(
                                  (rec) => (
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
                                  ),
                                )}
                              </>
                            )}
                          </View>
                        ) : null}
                      </View>
                    );
                  }

                  const mine = item.role === 'user';
                  return (
                    <View
                      key={item.id}
                      style={[
                        styles.messageRow,
                        mine && styles.messageRowMine,
                      ]}
                    >
                      {!mine ? (
                        <View style={styles.smallAvatar}>
                          <MaMaiAvatar size={26} />
                        </View>
                      ) : null}
                      <View
                        style={[
                          styles.bubble,
                          mine ? styles.userBubble : styles.assistantBubble,
                        ]}
                      >
                        {mine && item.anchor_preview ? (
                          <Text numberOfLines={1} style={styles.bubbleQuote}>
                            引用：{item.anchor_preview}
                          </Text>
                        ) : null}
                        <Text
                          style={[
                            styles.bubbleText,
                            mine && styles.userBubbleText,
                          ]}
                        >
                          {item.content}
                        </Text>
                        {!mine && item.suggested_draft ? (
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
                                color={colors.white}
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
                })}

                {streamingText !== null ? (
                  <View style={styles.messageRow}>
                    <View style={styles.smallAvatar}>
                      <MaMaiAvatar size={26} />
                    </View>
                    <View style={[styles.bubble, styles.assistantBubble]}>
                      {streamingText ? (
                        <Text style={styles.bubbleText}>{streamingText}</Text>
                      ) : (
                        <ActivityIndicator
                          size="small"
                          color={colors.lavenderDark}
                        />
                      )}
                    </View>
                  </View>
                ) : null}
              </ScrollView>

              {showIcebreakerChips ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.chipsRow}
                  keyboardShouldPersistTaps="handled"
                >
                  {quickPrompts.map((prompt) => (
                    <Pressable
                      key={prompt}
                      accessibilityRole="button"
                      onPress={() => void handleSendChat(prompt)}
                      style={styles.chip}
                    >
                      <Text style={styles.chipText}>{prompt}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              ) : null}

              {chatError ? (
                <Text accessibilityRole="alert" style={styles.errorText}>
                  {chatError}
                </Text>
              ) : null}

              <View style={styles.composerRow}>
                <TextInput
                  accessibilityLabel="跟麦麦说说"
                  multiline
                  value={input}
                  onChangeText={setInput}
                  placeholder="和麦麦说说，这里只对你可见…"
                  placeholderTextColor="#9A96AE"
                  style={styles.input}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="发送给麦麦"
                  disabled={!input.trim() || sending}
                  onPress={() => void handleSendChat()}
                  style={[
                    styles.sendButton,
                    (!input.trim() || sending) && styles.disabledButton,
                  ]}
                >
                  {sending ? (
                    <ActivityIndicator size="small" color={colors.white} />
                  ) : (
                    <Ionicons
                      name="paper-plane"
                      size={17}
                      color={colors.white}
                    />
                  )}
                </Pressable>
              </View>
            </View>
          ) : tab === 'memories' && mamaiTransport ? (
            <ScrollView
              style={styles.scrollArea}
              contentContainerStyle={styles.ventBody}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <MaMaiPreferencesPanel
                transport={mamaiTransport}
                active={visible && tab === 'memories'}
              />
            </ScrollView>
          ) : (
            <ScrollView
              style={styles.scrollArea}
              contentContainerStyle={styles.ventBody}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.ventNotice}>
                <Ionicons
                  name="lock-closed"
                  size={13}
                  color={colors.lavenderDark}
                />
                <Text style={styles.ventNoticeText}>
                  私密梳理不通知伴侣，也不进入关系状态监测
                </Text>
              </View>

              {ventReflection && ventDrafts ? (
                <View style={styles.ventResult}>
                  <View style={styles.ventResultHead}>
                    <Text style={styles.ventResultTitle}>四维梳理</Text>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        setVentReflection(null);
                        setVentDrafts(null);
                        setVentInput('');
                      }}
                    >
                      <Text style={styles.ventResetText}>重新梳理</Text>
                    </Pressable>
                  </View>

                  {VENT_INSIGHTS.map((item) => (
                    <View key={item.key} style={styles.insightBox}>
                      <Text style={styles.insightLabel}>{item.title}</Text>
                      <Text style={styles.insightValue}>
                        {ventReflection.analysis[item.key]}
                      </Text>
                    </View>
                  ))}

                  <View style={styles.draftTabs}>
                    {VENT_DRAFT_OPTIONS.map((opt) => (
                      <Pressable
                        key={opt.key}
                        accessibilityRole="button"
                        onPress={() => setSelectedVentDraft(opt.key)}
                        style={[
                          styles.tabPill,
                          selectedVentDraft === opt.key && styles.tabPillActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.tabLabel,
                            selectedVentDraft === opt.key &&
                              styles.tabLabelActive,
                          ]}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    ))}
                  </View>

                  <TextInput
                    accessibilityLabel="编辑私密梳理草稿"
                    multiline
                    value={ventDrafts[selectedVentDraft]}
                    onChangeText={(value) =>
                      setVentDrafts((prev) =>
                        prev ? { ...prev, [selectedVentDraft]: value } : prev,
                      )
                    }
                    style={styles.ventDraftInput}
                  />

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="填入聊天输入框"
                    disabled={!ventDrafts[selectedVentDraft].trim()}
                    onPress={() =>
                      onPutInComposer(ventDrafts[selectedVentDraft])
                    }
                    style={styles.ventPrimaryButton}
                  >
                    <Text style={styles.ventPrimaryText}>填入聊天输入框</Text>
                  </Pressable>
                </View>
              ) : (
                <View style={styles.ventForm}>
                  <TextInput
                    accessibilityLabel="私密梳理输入"
                    multiline
                    value={ventInput}
                    onChangeText={setVentInput}
                    placeholder="把刚刚没说出口的委屈、担心或想法原原本本倒出来…"
                    placeholderTextColor="#9A96AE"
                    style={styles.ventTextarea}
                  />
                  {ventError ? (
                    <Text accessibilityRole="alert" style={styles.errorText}>
                      {ventError}
                    </Text>
                  ) : null}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="请麦麦整理"
                    disabled={!ventInput.trim() || ventLoading}
                    onPress={() => void handleSubmitVent()}
                    style={[
                      styles.ventPrimaryButton,
                      (!ventInput.trim() || ventLoading) &&
                        styles.disabledButton,
                    ]}
                  >
                    {ventLoading ? (
                      <ActivityIndicator size="small" color={colors.white} />
                    ) : (
                      <Text style={styles.ventPrimaryText}>请麦麦整理</Text>
                    )}
                  </Pressable>
                </View>
              )}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(30, 26, 48, 0.34)',
  },
  sheet: {
    height: '82%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: '#FAF9FF',
    paddingTop: spacing.x2,
    paddingHorizontal: spacing.x4,
  },
  handle: {
    alignSelf: 'center',
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(102, 99, 126, 0.25)',
    marginBottom: spacing.x3,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.x2,
  },
  identity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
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
  newTopicButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.x3,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: 'rgba(111, 116, 216, 0.12)',
  },
  newTopicText: {
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '600',
  },
  closeButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.8)',
  },
  tabRow: {
    flexDirection: 'row',
    gap: spacing.x2,
    marginTop: spacing.x3,
  },
  tabPill: {
    paddingHorizontal: spacing.x3,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.85)',
  },
  tabPillActive: {
    backgroundColor: colors.lavender,
  },
  tabLabel: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '600',
  },
  tabLabelActive: {
    color: colors.white,
  },
  body: {
    flex: 1,
    marginTop: spacing.x2,
  },
  anchorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
    paddingHorizontal: spacing.x3,
    paddingVertical: spacing.x2,
    borderRadius: 14,
    backgroundColor: 'rgba(238,237,255,0.88)',
    marginBottom: spacing.x2,
  },
  anchorText: {
    flex: 1,
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 11,
  },
  scrollArea: {
    flex: 1,
  },
  messagesContainer: {
    paddingVertical: spacing.x2,
    gap: spacing.x3,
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
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.9)',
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
    backgroundColor: 'rgba(102, 99, 126, 0.28)',
  },
  dividerText: {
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
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bubble: {
    maxWidth: '82%',
    paddingHorizontal: spacing.x3,
    paddingVertical: spacing.x3,
    borderRadius: 18,
  },
  userBubble: {
    backgroundColor: colors.lavender,
    borderBottomRightRadius: 6,
  },
  assistantBubble: {
    backgroundColor: colors.white,
    borderBottomLeftRadius: 6,
  },
  bubbleQuote: {
    color: 'rgba(255,255,255,0.82)',
    fontFamily: fonts.body,
    fontSize: 10,
    marginBottom: 4,
  },
  bubbleText: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 21,
  },
  userBubbleText: {
    color: colors.white,
  },
  draftCallout: {
    marginTop: spacing.x2,
    padding: spacing.x2,
    borderRadius: 12,
    backgroundColor: 'rgba(238,237,255,0.75)',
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
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: colors.lavenderDark,
  },
  fillComposerText: {
    color: colors.white,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '600',
  },
  chipsRow: {
    paddingVertical: spacing.x2,
    gap: spacing.x2,
    alignItems: 'center',
  },
  chip: {
    paddingHorizontal: spacing.x3,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(111, 116, 216, 0.25)',
  },
  chipText: {
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 12,
  },
  errorText: {
    color: colors.danger,
    fontFamily: fonts.body,
    fontSize: 11,
    marginBottom: spacing.x1,
  },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.x2,
    paddingTop: spacing.x1,
  },
  input: {
    flex: 1,
    minHeight: 42,
    maxHeight: 100,
    borderRadius: radius.large,
    backgroundColor: colors.white,
    paddingHorizontal: spacing.x3,
    paddingVertical: 9,
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
  },
  sendButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.lavender,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledButton: {
    opacity: 0.48,
  },
  ventBody: {
    paddingVertical: spacing.x3,
    gap: spacing.x3,
  },
  ventNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.x3,
    paddingVertical: spacing.x2,
    borderRadius: 14,
    backgroundColor: 'rgba(238,237,255,0.8)',
  },
  ventNoticeText: {
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 11,
  },
  ventForm: {
    gap: spacing.x3,
  },
  ventTextarea: {
    minHeight: 140,
    borderRadius: radius.large,
    backgroundColor: colors.white,
    padding: spacing.x3,
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    textAlignVertical: 'top',
  },
  ventPrimaryButton: {
    minHeight: 44,
    borderRadius: 22,
    backgroundColor: colors.lavender,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.x4,
  },
  ventPrimaryText: {
    color: colors.white,
    fontFamily: fonts.body,
    fontSize: 14,
    fontWeight: '700',
  },
  ventResult: {
    gap: spacing.x2,
  },
  ventResultHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  ventResultTitle: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    fontWeight: '700',
  },
  ventResetText: {
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '600',
  },
  insightBox: {
    padding: spacing.x3,
    borderRadius: 14,
    backgroundColor: colors.white,
    gap: 4,
  },
  insightLabel: {
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '700',
  },
  insightValue: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
  },
  draftTabs: {
    flexDirection: 'row',
    gap: spacing.x2,
    marginTop: spacing.x1,
  },
  ventDraftInput: {
    minHeight: 84,
    borderRadius: 14,
    backgroundColor: colors.white,
    padding: spacing.x3,
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 13,
    textAlignVertical: 'top',
  },
  systemCard: {
    padding: spacing.x3,
    borderRadius: 16,
    backgroundColor: 'rgba(244, 242, 255, 0.96)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(111, 116, 216, 0.25)',
    gap: spacing.x2,
  },
  systemCardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  systemCardTitle: {
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
  },
  analysisBox: {
    paddingTop: spacing.x1,
    gap: spacing.x2,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(102, 99, 126, 0.2)',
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
});
