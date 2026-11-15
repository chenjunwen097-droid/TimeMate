import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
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

import { BottomSheet, PrimaryButton, Screen } from '@/components/AppChrome';
import type { ConversationTransport, RealtimeMessage } from '@/messages/transport';
import { usePrototype } from '@/prototype/PrototypeContext';
import type { CommunicationStatusKind } from '@/prototype/types';
import { ResponseGuidanceSheet } from '@/responseGuidance/ResponseGuidanceSheet';
import type { ResponseGuidanceTransport } from '@/responseGuidance/types';
import type {
  PartnerStatus,
  PartnerStatusCollection,
  PartnerStatusKind,
  PartnerStatusTransport,
} from '@/status/types';
import { colors, fonts, radius, spacing, typeScale } from '@/theme';
import type {
  UnderstandingFeedbackState,
  UnderstandingFeedbackTransport,
} from '@/understandingFeedback/types';

const statusOptions: {
  kind: PartnerStatusKind;
  prototypeKind: CommunicationStatusKind;
  title: string;
  body: string;
  icon: keyof typeof Ionicons.glyphMap;
  prototypeExpiry: string;
}[] = [
  {
    kind: 'available',
    prototypeKind: 'available',
    title: '现在可以聊',
    body: '默认 8 小时后自动结束',
    icon: 'chatbubble-outline',
    prototypeExpiry: '今天 23:45',
  },
  {
    kind: 'cool_down',
    prototypeKind: 'coolDown',
    title: '需要缓一缓',
    body: '给情绪一点空间',
    icon: 'leaf-outline',
    prototypeExpiry: '今天 23:45',
  },
  {
    kind: 'unavailable',
    prototypeKind: 'unavailable',
    title: '暂时不方便回复',
    body: '不是冷淡，只是现在没空',
    icon: 'time-outline',
    prototypeExpiry: '明天 03:45',
  },
  {
    kind: 'reply_by',
    prototypeKind: 'replyBy',
    title: '会在指定时间回复',
    body: '最多可选择未来 24 小时',
    icon: 'alarm-outline',
    prototypeExpiry: '今天 21:30',
  },
];

const feedbackOptions: {
  value: UnderstandingFeedbackState;
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { value: 'understood', title: '我听懂了', icon: 'checkmark-circle-outline' },
  {
    value: 'need_clarification',
    title: '想再确认一下',
    icon: 'help-circle-outline',
  },
  {
    value: 'need_more_time',
    title: '需要一点时间',
    icon: 'hourglass-outline',
  },
];

interface ConversationScreenProps {
  transport: ConversationTransport;
  guidanceTransport?: ResponseGuidanceTransport;
  statusTransport?: PartnerStatusTransport;
  feedbackTransport?: UnderstandingFeedbackTransport;
  now?: () => Date;
  statusRefreshMs?: number;
  currentUserId: string;
  partnerName: string;
}

type LoadState = 'loading' | 'ready' | 'error';
type PendingState = 'sending' | 'failed';

interface PendingMessage {
  localId: string;
  idempotencyKey: string;
  content: string;
  state: PendingState;
}

function formatMessageTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function newIdempotencyKey(): string {
  return `mobile-message-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function activePartnerCommunicationStatus(
  status: PartnerStatus | null,
  now: Date,
): PartnerStatus | null {
  if (!status) return null;
  const expiresAt = new Date(status.expires_at);
  if (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= now.getTime()) {
    return null;
  }
  return status;
}

function partnerStatusLabel(kind: PartnerStatus['kind']): string {
  if (kind === 'available') return '现在可以聊';
  if (kind === 'cool_down') return '需要缓一缓';
  if (kind === 'unavailable') return '暂时不方便回复';
  return '会在指定时间回复';
}

function formatPartnerStatusExpiry(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const hours = date.getHours().toString().padStart(2, '0');
  const minutes = date.getMinutes().toString().padStart(2, '0');
  return `${date.getMonth() + 1}月${date.getDate()}日 ${hours}:${minutes}`;
}

function canExtendPartnerStatus(status: PartnerStatus, now: Date): boolean {
  const latestAllowed = new Date(status.created_at).getTime() + 24 * 60 * 60 * 1000;
  return (
    !Number.isNaN(latestAllowed) &&
    latestAllowed > now.getTime() &&
    latestAllowed > new Date(status.expires_at).getTime()
  );
}

function partnerStatusExtension(status: PartnerStatus, now: Date): string {
  const desired = now.getTime() + 8 * 60 * 60 * 1000;
  const latestAllowed = new Date(status.created_at).getTime() + 24 * 60 * 60 * 1000;
  return new Date(Math.min(desired, latestAllowed)).toISOString();
}

function mergeServerMessages(
  current: RealtimeMessage[],
  incoming: RealtimeMessage[],
): RealtimeMessage[] {
  const byId = new Map(current.map((item) => [item.id, item]));
  incoming.forEach((item) => byId.set(item.id, item));
  return Array.from(byId.values()).sort((first, second) =>
    first.created_at.localeCompare(second.created_at),
  );
}

export function ConversationScreen({
  transport,
  guidanceTransport,
  statusTransport,
  feedbackTransport,
  now = () => new Date(),
  statusRefreshMs = 30_000,
  currentUserId,
  partnerName,
}: ConversationScreenProps) {
  const insets = useSafeAreaInsets();
  const {
    composerDraft,
    setComposerDraft,
    partnerStatus,
    setPartnerStatus,
    clearPartnerStatus,
    guidanceDraft,
    setGuidanceDraft,
  } = usePrototype();
  const [messages, setMessages] = useState<RealtimeMessage[]>([]);
  const [pendingMessages, setPendingMessages] = useState<PendingMessage[]>([]);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [readMessageIds, setReadMessageIds] = useState<Set<string>>(() => new Set());
  const [isReconnecting, setIsReconnecting] = useState(false);
  const markedReadIds = useRef(new Set<string>());
  const [composerMenu, setComposerMenu] = useState(false);
  const [statusSheet, setStatusSheet] = useState(false);
  const [showReplyTimes, setShowReplyTimes] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [messageSheet, setMessageSheet] = useState<RealtimeMessage | null>(null);
  const [guidanceTarget, setGuidanceTarget] = useState<RealtimeMessage | null>(null);
  const [guidanceVisible, setGuidanceVisible] = useState(false);
  const [remoteStatuses, setRemoteStatuses] =
    useState<PartnerStatusCollection | null>(null);
  const [, setStatusClockTick] = useState(0);
  const partnerInitial = partnerName.trim().slice(0, 1).toUpperCase() || '伴';
  const currentTime = now();
  const activePartnerStatus = activePartnerCommunicationStatus(
    remoteStatuses?.partner ?? null,
    currentTime,
  );
  const activeOwnStatus = activePartnerCommunicationStatus(
    remoteStatuses?.mine ?? null,
    currentTime,
  );
  const remotePartnerStatusText =
    activePartnerStatus === null
      ? null
      : `${partnerName}：${partnerStatusLabel(activePartnerStatus.kind)} · ${formatPartnerStatusExpiry(activePartnerStatus.expires_at)} 结束`;
  const remoteOwnStatusText =
    activeOwnStatus === null
      ? null
      : `你：${partnerStatusLabel(activeOwnStatus.kind)} · ${formatPartnerStatusExpiry(activeOwnStatus.expires_at)} 结束`;

  const loadMessages = useCallback(async () => {
    try {
      const page = await transport.loadPage();
      setMessages((current) => mergeServerMessages(current, page.items));
      setNextCursor(page.next_cursor);
      setLoadError(null);
      setLoadState('ready');
    } catch {
      setLoadError('暂时无法加载对话，请检查网络后重试。');
      setLoadState('error');
    }
  }, [transport]);

  useEffect(() => {
    void Promise.resolve().then(loadMessages);
  }, [loadMessages]);

  useEffect(() => {
    if (!statusTransport) return;
    let active = true;
    void statusTransport
      .load()
      .then((statuses) => {
        if (active) setRemoteStatuses(statuses);
      })
      .catch(() => {
        if (active) setRemoteStatuses(null);
      });
    return () => {
      active = false;
    };
  }, [statusTransport]);

  useEffect(() => {
    if (!statusTransport) return;
    const timer = setInterval(
      () => setStatusClockTick((tick) => tick + 1),
      statusRefreshMs,
    );
    return () => clearInterval(timer);
  }, [statusRefreshMs, statusTransport]);

  useEffect(() => {
    return transport.subscribe({
      onMessage: (serverMessage) => {
        setMessages((current) => mergeServerMessages(current, [serverMessage]));
      },
      onRead: (read) => {
        setReadMessageIds((current) => {
          const next = new Set(current);
          next.add(read.message_id);
          return next;
        });
      },
      onConnected: () => {
        setIsReconnecting(false);
        void loadMessages();
      },
      onDisconnected: () => {
        setIsReconnecting(true);
      },
    });
  }, [loadMessages, transport]);

  useEffect(() => {
    messages.forEach((message) => {
      if (
        message.sender_id === currentUserId ||
        markedReadIds.current.has(message.id)
      ) {
        return;
      }
      markedReadIds.current.add(message.id);
      void transport.markRead(message.id).catch(() => {
        markedReadIds.current.delete(message.id);
      });
    });
  }, [currentUserId, messages, transport]);

  const loadOlderMessages = async () => {
    if (!nextCursor || isLoadingOlder) return;
    setIsLoadingOlder(true);
    try {
      const page = await transport.loadPage(nextCursor);
      setMessages((current) => mergeServerMessages(current, page.items));
      setNextCursor(page.next_cursor);
      setLoadError(null);
    } catch {
      setLoadError('更早的消息暂时无法加载，请稍后重试。');
    } finally {
      setIsLoadingOlder(false);
    }
  };

  const openGuidance = () => {
    if (!messageSheet || !guidanceTransport) return;
    if (guidanceTarget?.id !== messageSheet.id) {
      setGuidanceDraft('');
    }
    setGuidanceTarget(messageSheet);
    setMessageSheet(null);
    setGuidanceVisible(true);
  };

  const updatePartnerStatus = async (
    kind: PartnerStatusKind,
    expiresAt?: string,
  ) => {
    if (!statusTransport) return;
    setStatusError(null);
    try {
      const updated = await statusTransport.set(kind, expiresAt);
      setRemoteStatuses((current) => ({
        mine: updated,
        partner: current?.partner ?? null,
      }));
      setStatusSheet(false);
      setShowReplyTimes(false);
    } catch {
      setStatusError('状态暂时没有保存成功，可以再试一次。');
    }
  };

  const clearCurrentPartnerStatus = async () => {
    if (!statusTransport) {
      clearPartnerStatus();
      setStatusSheet(false);
      return;
    }
    setStatusError(null);
    try {
      await statusTransport.clear();
      setRemoteStatuses((current) => ({
        mine: null,
        partner: current?.partner ?? null,
      }));
      setStatusSheet(false);
    } catch {
      setStatusError('状态暂时没有清除成功，可以再试一次。');
    }
  };

  const updateUnderstandingFeedback = async (
    state: UnderstandingFeedbackState,
  ) => {
    if (!messageSheet || !feedbackTransport) return;
    setFeedbackError(null);
    try {
      const feedback = await feedbackTransport.set(messageSheet.id, state);
      setMessages((current) =>
        current.map((message) =>
          message.id === feedback.message_id
            ? { ...message, understanding_feedback: feedback }
            : message,
        ),
      );
      setMessageSheet(null);
    } catch {
      setFeedbackError('理解反馈暂时没有保存成功，可以再试一次。');
    }
  };

  const withdrawUnderstandingFeedback = async () => {
    if (!messageSheet || !feedbackTransport) return;
    setFeedbackError(null);
    try {
      await feedbackTransport.withdraw(messageSheet.id);
      setMessages((current) =>
        current.map((message) =>
          message.id === messageSheet.id
            ? { ...message, understanding_feedback: null }
            : message,
        ),
      );
      setMessageSheet(null);
    } catch {
      setFeedbackError('理解反馈暂时没有撤回成功，可以再试一次。');
    }
  };

  const submitPendingMessage = async (pending: PendingMessage) => {
    setPendingMessages((current) =>
      current.map((item) =>
        item.localId === pending.localId ? { ...item, state: 'sending' } : item,
      ),
    );
    try {
      const serverMessage = await transport.sendMessage(
        pending.content,
        pending.idempotencyKey,
      );
      setMessages((current) => mergeServerMessages(current, [serverMessage]));
      setPendingMessages((current) =>
        current.filter((item) => item.localId !== pending.localId),
      );
    } catch {
      setPendingMessages((current) =>
        current.map((item) =>
          item.localId === pending.localId ? { ...item, state: 'failed' } : item,
        ),
      );
    }
  };

  const sendComposerDraft = () => {
    const content = composerDraft.trim();
    if (!content) return;
    const pending: PendingMessage = {
      localId: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      idempotencyKey: newIdempotencyKey(),
      content,
      state: 'sending',
    };
    setComposerDraft('');
    setPendingMessages((current) => [...current, pending]);
    void submitPendingMessage(pending);
  };

  return (
    <Screen scroll={false} padded={false} bottomInset={false}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.header}>
          <Pressable accessibilityLabel="返回" onPress={() => router.back()} style={styles.headerButton}>
            <Ionicons name="chevron-back" size={22} color={colors.ink} />
          </Pressable>
          <View style={styles.partnerIdentity}>
            <View style={styles.partnerAvatar}>
              <Text style={styles.partnerLetter}>{partnerInitial}</Text>
              <View style={styles.onlineDot} />
            </View>
            <View>
              <Text style={styles.partnerName}>{partnerName}</Text>
              <Text style={styles.partnerMeta}>你的伴侣</Text>
            </View>
          </View>
          <Pressable accessibilityLabel="对话选项" style={styles.headerButton}>
            <Ionicons name="ellipsis-horizontal" size={21} color={colors.ink} />
          </Pressable>
        </View>

        <View style={styles.statusStrip}>
          <View style={styles.statusCopy}>
            <Ionicons name="alarm-outline" size={16} color={colors.lavenderDark} />
            <View style={styles.statusTextBlock}>
              {statusTransport ? (
                remotePartnerStatusText || remoteOwnStatusText ? (
                  <>
                    {remotePartnerStatusText ? (
                      <Text style={styles.statusText}>
                        {remotePartnerStatusText}
                      </Text>
                    ) : null}
                    {remoteOwnStatusText ? (
                      <Text style={styles.statusText}>{remoteOwnStatusText}</Text>
                    ) : null}
                  </>
                ) : (
                  <Text style={styles.statusText}>当前没有设置沟通状态</Text>
                )
              ) : (
                <Text style={styles.statusText}>
                  {partnerStatus.expiresAt === '未设置'
                    ? '当前没有设置沟通状态'
                    : `会在 ${partnerStatus.expiresAt} 前回复`}
                </Text>
              )}
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setStatusError(null);
              setShowReplyTimes(false);
              setStatusSheet(true);
            }}
          >
            <Text style={styles.statusAction}>调整</Text>
          </Pressable>
        </View>
        {isReconnecting ? (
          <View accessibilityRole="alert" style={styles.reconnectNotice}>
            <Ionicons name="cloud-offline-outline" size={14} color={colors.inkSoft} />
            <Text style={styles.reconnectText}>连接中断，正在恢复消息…</Text>
          </View>
        ) : null}

        <ScrollView
          style={styles.flex}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.messages}
        >
          <Text style={styles.dayLabel}>今天</Text>
          {loadState === 'loading' ? (
            <View accessibilityLabel="正在加载对话" style={styles.loadingState}>
              <ActivityIndicator color={colors.lavender} />
              <Text style={styles.loadingText}>正在加载你们的对话…</Text>
            </View>
          ) : null}
          {loadState === 'error' ? (
            <View accessibilityRole="alert" style={styles.loadError}>
              <Text style={styles.loadErrorText}>{loadError}</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setLoadState('loading');
                  setLoadError(null);
                  void loadMessages();
                }}
              >
                <Text style={styles.retryText}>重新加载</Text>
              </Pressable>
            </View>
          ) : null}
          {loadState === 'ready' && messages.length === 0 ? (
            <View style={styles.emptyState}>
              <Ionicons name="chatbubble-ellipses-outline" size={24} color={colors.lavenderDark} />
              <Text style={styles.emptyTitle}>从一句真心话开始</Text>
              <Text style={styles.emptyBody}>这里只有你们两个人能看到。</Text>
            </View>
          ) : null}
          {loadState === 'ready' && nextCursor ? (
            <>
              {loadError ? (
                <Text accessibilityRole="alert" style={styles.inlineError}>
                  {loadError}
                </Text>
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="加载更早消息"
                disabled={isLoadingOlder}
                hitSlop={4}
                onPress={() => void loadOlderMessages()}
                style={styles.loadOlder}
              >
                {isLoadingOlder ? (
                  <ActivityIndicator size="small" color={colors.lavenderDark} />
                ) : (
                  <Text style={styles.loadOlderText}>加载更早消息</Text>
                )}
              </Pressable>
            </>
          ) : null}
          {messages.map((message) => {
            const mine = message.sender_id === currentUserId;
            const feedback = message.understanding_feedback;
            return (
              <View key={message.id} style={[styles.messageRow, mine && styles.messageRowMine]}>
                {!mine ? (
                  <View style={styles.smallAvatar}>
                    <Text style={styles.smallAvatarText}>{partnerInitial}</Text>
                  </View>
                ) : null}
                <View style={[styles.messageColumn, mine && styles.messageColumnMine]}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      mine
                        ? `我发送的消息：${message.content}`
                        : `收到的消息：${message.content}`
                    }
                    onLongPress={() => !mine && setMessageSheet(message)}
                    delayLongPress={260}
                    style={({ pressed }) => [
                      styles.bubble,
                      mine ? styles.myBubble : styles.partnerBubble,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={[styles.messageText, mine && styles.myMessageText]}>
                      {message.content}
                    </Text>
                  </Pressable>
                  <View style={[styles.messageMeta, mine && styles.messageMetaMine]}>
                    <Text style={styles.time}>{formatMessageTime(message.created_at)}</Text>
                    {mine ? (
                      <Text style={styles.deliveryText}>
                        {readMessageIds.has(message.id) ? '已读' : '已发送'}
                      </Text>
                    ) : null}
                    {feedback ? (
                      <View style={styles.feedbackBadge}>
                        <Ionicons name="checkmark" size={11} color={colors.mintDark} />
                        <Text style={styles.feedbackText}>
                          {feedback.state === 'understood'
                            ? mine
                              ? '对方已理解'
                              : '你已理解'
                            : feedback.state === 'need_clarification'
                              ? mine
                                ? '对方想再确认'
                                : '你想再确认'
                              : mine
                                ? '对方需要时间'
                                : '你需要时间'}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </View>
              </View>
            );
          })}
          {pendingMessages.map((pending) => (
            <View
              key={pending.localId}
              style={[styles.messageRow, styles.messageRowMine]}
            >
              <View style={[styles.messageColumn, styles.messageColumnMine]}>
                <View style={[styles.bubble, styles.myBubble]}>
                  <Text style={[styles.messageText, styles.myMessageText]}>
                    {pending.content}
                  </Text>
                </View>
                {pending.state === 'failed' ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="重试发送"
                    onPress={() => void submitPendingMessage(pending)}
                    style={styles.failedDelivery}
                  >
                    <Ionicons name="alert-circle-outline" size={13} color={colors.danger} />
                    <Text style={styles.failedDeliveryText}>未发送，点此重试</Text>
                  </Pressable>
                ) : (
                  <Text style={styles.deliveryText}>发送中…</Text>
                )}
              </View>
            </View>
          ))}
        </ScrollView>

        <View style={[styles.composerArea, { paddingBottom: Math.max(insets.bottom + 10, 18) }]}>
          <Pressable
            accessibilityLabel="更多操作"
            hitSlop={4}
            onPress={() => setComposerMenu(true)}
            style={styles.plusButton}
          >
            <Ionicons name="add" size={23} color={colors.lavenderDark} />
          </Pressable>
          <TextInput
            accessibilityLabel="消息输入框"
            multiline
            value={composerDraft}
            onChangeText={setComposerDraft}
            placeholder="说点什么..."
            placeholderTextColor="rgba(102,99,126,0.54)"
            style={styles.composerInput}
          />
          <Pressable
            accessibilityLabel="发送消息"
            hitSlop={4}
            disabled={!composerDraft.trim()}
            onPress={sendComposerDraft}
            style={[styles.sendButton, !composerDraft.trim() && styles.sendButtonDisabled]}
          >
            <Ionicons name="arrow-up" size={20} color={colors.white} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      <BottomSheet visible={composerMenu} onClose={() => setComposerMenu(false)} title="想怎么表达？">
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setComposerMenu(false);
            router.push('/private-vent');
          }}
          style={styles.sheetAction}
        >
          <View style={[styles.sheetActionIcon, { backgroundColor: colors.lavenderPale }]}>
            <Ionicons name="leaf-outline" size={22} color={colors.lavenderDark} />
          </View>
          <View style={styles.sheetActionCopy}>
            <Text style={styles.sheetActionTitle}>Private Vent</Text>
            <Text style={styles.sheetActionBody}>先只对自己说，整理好再决定是否分享</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.inkSoft} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setComposerMenu(false);
            setStatusSheet(true);
          }}
          style={styles.sheetAction}
        >
          <View style={[styles.sheetActionIcon, { backgroundColor: colors.peachPale }]}>
            <Ionicons name="alarm-outline" size={22} color="#A96167" />
          </View>
          <View style={styles.sheetActionCopy}>
            <Text style={styles.sheetActionTitle}>沟通状态</Text>
            <Text style={styles.sheetActionBody}>让对方知道你现在能不能聊</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.inkSoft} />
        </Pressable>
      </BottomSheet>

      <BottomSheet visible={statusSheet} onClose={() => setStatusSheet(false)} title="现在的沟通状态">
        <Text style={styles.sheetDescription}>状态会显示具体结束时间，不产生催促提醒。</Text>
        {activeOwnStatus && statusTransport ? (
          <View style={styles.currentStatusPanel}>
            <Text style={styles.currentStatusLabel}>你的当前状态</Text>
            <Text style={styles.currentStatusValue}>
              {partnerStatusLabel(activeOwnStatus.kind)} ·{' '}
              {formatPartnerStatusExpiry(activeOwnStatus.expires_at)} 结束
            </Text>
            {canExtendPartnerStatus(activeOwnStatus, currentTime) ? (
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  void updatePartnerStatus(
                    activeOwnStatus.kind,
                    partnerStatusExtension(activeOwnStatus, currentTime),
                  )
                }
                style={styles.extendStatus}
              >
                <Ionicons
                  name="time-outline"
                  size={17}
                  color={colors.lavenderDark}
                />
                <Text style={styles.extendStatusText}>延长到 8 小时后</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {statusOptions.map((option) => (
          <Pressable
            key={option.kind}
            accessibilityRole="button"
            onPress={() => {
              if (statusTransport) {
                if (option.kind === 'reply_by') {
                  setShowReplyTimes(true);
                  return;
                }
                void updatePartnerStatus(option.kind);
                return;
              }
              setPartnerStatus({
                kind: option.prototypeKind,
                expiresAt: option.prototypeExpiry,
              });
              setStatusSheet(false);
            }}
            style={styles.optionRow}
          >
            <View style={styles.optionIcon}>
              <Ionicons name={option.icon} size={19} color={colors.lavenderDark} />
            </View>
            <View style={styles.optionCopy}>
              <Text style={styles.optionTitle}>{option.title}</Text>
              <Text style={styles.optionBody}>{option.body}</Text>
            </View>
          </Pressable>
        ))}
        {showReplyTimes && statusTransport ? (
          <View style={styles.replyTimePanel}>
            <Text style={styles.replyTimeTitle}>选择回复时间</Text>
            <Text style={styles.replyTimeHint}>
              只显示明确时间，最多可以选择未来 24 小时。
            </Text>
            <View style={styles.replyTimeOptions}>
              {[1, 4, 8, 12].map((hours) => (
                <Pressable
                  key={hours}
                  accessibilityRole="button"
                  onPress={() =>
                    void updatePartnerStatus(
                      'reply_by',
                      new Date(
                        currentTime.getTime() + hours * 60 * 60 * 1000,
                      ).toISOString(),
                    )
                  }
                  style={({ pressed }) => [
                    styles.replyTimeOption,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.replyTimeOptionText}>
                    {hours} 小时后
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}
        {statusError ? (
          <Text accessibilityRole="alert" style={styles.statusError}>
            {statusError}
          </Text>
        ) : null}
        <Pressable
          accessibilityRole="button"
          onPress={() => void clearCurrentPartnerStatus()}
          style={styles.clearStatus}
        >
          <Text style={styles.clearStatusText}>清除当前状态</Text>
        </Pressable>
      </BottomSheet>

      <BottomSheet
        visible={Boolean(messageSheet)}
        onClose={() => setMessageSheet(null)}
        title="这条消息对你意味着什么？"
      >
        <View style={styles.quoteBubble}>
          <Text numberOfLines={3} style={styles.quoteText}>
            {messageSheet?.content}
          </Text>
        </View>
        <PrimaryButton label="请麦麦帮我回应" icon="sparkles-outline" onPress={openGuidance} />
        <View style={styles.feedbackOptions}>
          {feedbackOptions.map((option) => (
            <Pressable
              key={option.value}
              accessibilityRole="button"
              accessibilityLabel={`理解反馈：${option.title}`}
              onPress={() => void updateUnderstandingFeedback(option.value)}
              style={({ pressed }) => [
                styles.feedbackOption,
                messageSheet?.understanding_feedback?.state === option.value &&
                  styles.feedbackOptionSelected,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons name={option.icon} size={19} color={colors.mintDark} />
              <Text style={styles.feedbackOptionText}>{option.title}</Text>
            </Pressable>
          ))}
        </View>
        {messageSheet?.understanding_feedback ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="撤回理解反馈"
            onPress={() => void withdrawUnderstandingFeedback()}
            style={styles.withdrawFeedback}
          >
            <Text style={styles.withdrawFeedbackText}>撤回当前理解反馈</Text>
          </Pressable>
        ) : null}
        {feedbackError ? (
          <Text accessibilityRole="alert" style={styles.statusError}>
            {feedbackError}
          </Text>
        ) : null}
        <Text style={styles.sheetDescription}>理解反馈只显示最新状态，不会通知，也不计分。</Text>
      </BottomSheet>

      {guidanceTarget && guidanceTransport ? (
        <ResponseGuidanceSheet
          key={guidanceTarget.id}
          visible={guidanceVisible}
          message={guidanceTarget}
          transport={guidanceTransport}
          draft={guidanceDraft}
          onDraftChange={setGuidanceDraft}
          onPutInComposer={() => {
            const text = guidanceDraft.trim();
            if (!text) return;
            setComposerDraft(text);
            setGuidanceVisible(false);
          }}
          onClose={() => setGuidanceVisible(false)}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  header: {
    minHeight: 68,
    paddingHorizontal: spacing.x4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.64)',
  },
  partnerIdentity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
  },
  partnerAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.peach,
    alignItems: 'center',
    justifyContent: 'center',
  },
  partnerLetter: {
    color: '#704746',
    fontFamily: fonts.display,
    fontSize: 17,
    fontWeight: '700',
  },
  onlineDot: {
    position: 'absolute',
    right: 0,
    bottom: 1,
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: '#6DB38D',
    borderWidth: 2,
    borderColor: colors.white,
  },
  partnerName: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '700',
  },
  partnerMeta: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
    lineHeight: 14,
  },
  statusStrip: {
    marginHorizontal: spacing.x5,
    minHeight: 42,
    borderRadius: 18,
    paddingHorizontal: spacing.x3,
    backgroundColor: 'rgba(238,237,255,0.78)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statusCopy: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
  },
  statusTextBlock: {
    flex: 1,
    gap: 1,
  },
  statusText: {
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '600',
  },
  statusAction: {
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '700',
  },
  currentStatusPanel: {
    borderRadius: radius.medium,
    backgroundColor: 'rgba(238,237,255,0.72)',
    padding: spacing.x3,
    gap: spacing.x2,
  },
  currentStatusLabel: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
    fontWeight: '700',
  },
  currentStatusValue: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '600',
  },
  extendStatus: {
    minHeight: 40,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.78)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
  },
  extendStatusText: {
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '700',
  },
  reconnectNotice: {
    minHeight: 34,
    marginHorizontal: spacing.x5,
    marginTop: spacing.x2,
    borderRadius: radius.small,
    backgroundColor: 'rgba(255,255,255,0.7)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
  },
  reconnectText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
  },
  messages: {
    paddingHorizontal: spacing.x4,
    paddingTop: spacing.x4,
    paddingBottom: spacing.x4,
    gap: spacing.x4,
  },
  loadingState: {
    minHeight: 180,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x3,
  },
  loadingText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.small,
  },
  loadError: {
    borderRadius: radius.medium,
    backgroundColor: 'rgba(255,255,255,0.72)',
    padding: spacing.x4,
    alignItems: 'center',
    gap: spacing.x3,
  },
  loadErrorText: {
    color: colors.danger,
    fontFamily: fonts.body,
    ...typeScale.small,
    textAlign: 'center',
  },
  retryText: {
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
  },
  emptyState: {
    minHeight: 180,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
  },
  emptyTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    ...typeScale.subtitle,
  },
  emptyBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.small,
  },
  loadOlder: {
    minHeight: 44,
    alignSelf: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.x3,
  },
  loadOlderText: {
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '600',
  },
  inlineError: {
    color: colors.danger,
    fontFamily: fonts.body,
    fontSize: 10,
    textAlign: 'center',
  },
  dayLabel: {
    alignSelf: 'center',
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
    marginBottom: spacing.x1,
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
    backgroundColor: colors.peach,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallAvatarText: {
    color: '#704746',
    fontFamily: fonts.body,
    fontSize: 10,
    fontWeight: '700',
  },
  messageColumn: {
    maxWidth: '76%',
    gap: 5,
  },
  messageColumnMine: {
    alignItems: 'flex-end',
  },
  bubble: {
    paddingHorizontal: spacing.x4,
    paddingVertical: spacing.x3,
    borderRadius: 20,
  },
  partnerBubble: {
    borderBottomLeftRadius: 7,
    backgroundColor: 'rgba(255,255,255,0.82)',
  },
  myBubble: {
    borderBottomRightRadius: 7,
    backgroundColor: colors.lavender,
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
  messageMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
  },
  messageMetaMine: {
    justifyContent: 'flex-end',
  },
  time: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 9,
  },
  deliveryText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 9,
  },
  failedDelivery: {
    minHeight: 30,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  failedDeliveryText: {
    color: colors.danger,
    fontFamily: fonts.body,
    fontSize: 10,
    fontWeight: '600',
  },
  feedbackBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(223,244,235,0.9)',
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  feedbackText: {
    color: colors.mintDark,
    fontFamily: fonts.body,
    fontSize: 9,
    fontWeight: '600',
  },
  composerArea: {
    paddingTop: spacing.x3,
    paddingHorizontal: spacing.x4,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.x2,
    backgroundColor: 'rgba(250,249,255,0.92)',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  plusButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.lavenderPale,
    alignItems: 'center',
    justifyContent: 'center',
  },
  composerInput: {
    flex: 1,
    minHeight: 42,
    maxHeight: 104,
    borderRadius: 21,
    paddingHorizontal: spacing.x4,
    paddingVertical: 10,
    backgroundColor: colors.white,
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 21,
  },
  sendButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.lavender,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendButtonDisabled: {
    opacity: 0.38,
  },
  sheetAction: {
    minHeight: 70,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x3,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  sheetActionIcon: {
    width: 46,
    height: 46,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetActionCopy: {
    flex: 1,
    gap: 2,
  },
  sheetActionTitle: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '700',
  },
  sheetActionBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
  },
  sheetDescription: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
  },
  optionRow: {
    minHeight: 62,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x3,
  },
  optionIcon: {
    width: 40,
    height: 40,
    borderRadius: 15,
    backgroundColor: colors.lavenderPale,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionCopy: {
    flex: 1,
    gap: 2,
  },
  optionTitle: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    fontWeight: '700',
  },
  optionBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
  },
  replyTimePanel: {
    borderRadius: radius.medium,
    backgroundColor: 'rgba(255,248,242,0.82)',
    padding: spacing.x3,
    gap: spacing.x2,
  },
  replyTimeTitle: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '700',
  },
  replyTimeHint: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
    lineHeight: 15,
  },
  replyTimeOptions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.x2,
  },
  replyTimeOption: {
    minHeight: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.white,
    paddingHorizontal: spacing.x3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  replyTimeOptionText: {
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '700',
  },
  statusError: {
    color: colors.danger,
    fontFamily: fonts.body,
    fontSize: 10,
    textAlign: 'center',
  },
  clearStatus: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearStatusText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
  },
  quoteBubble: {
    borderRadius: radius.medium,
    backgroundColor: colors.lavenderPale,
    padding: spacing.x4,
  },
  quoteText: {
    color: colors.ink,
    fontFamily: fonts.body,
    ...typeScale.body,
  },
  feedbackOptions: {
    flexDirection: 'row',
    gap: spacing.x2,
  },
  feedbackOption: {
    flex: 1,
    minHeight: 76,
    borderRadius: 18,
    backgroundColor: 'rgba(223,244,235,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x1,
    paddingHorizontal: spacing.x2,
  },
  feedbackOptionSelected: {
    borderWidth: 1,
    borderColor: 'rgba(59,121,103,0.32)',
    backgroundColor: 'rgba(203,235,221,0.9)',
  },
  feedbackOptionText: {
    color: colors.mintDark,
    fontFamily: fonts.body,
    fontSize: 10,
    fontWeight: '600',
    textAlign: 'center',
  },
  withdrawFeedback: {
    minHeight: 42,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  withdrawFeedbackText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.8,
  },
});
