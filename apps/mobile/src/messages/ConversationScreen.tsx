import { Ionicons } from '@expo/vector-icons';
import { VideoView, useVideoPlayer } from 'expo-video';
import { router } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  AppState,
  BackHandler,
  FlatList,
  type GestureResponderEvent,
  Image,
  Keyboard,
  Linking,
  Modal,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Reanimated, {
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  BottomSheet,
  ConfirmDialog,
  Screen,
} from '@/components/AppChrome';
import { CapsuleArtifact } from '@/components/Illustrations';
import { BackButton } from '@/components/ui/BackButton';
import {
  composerBottomPadding,
  useKeyboardMetrics,
} from '@/components/keyboardOverlap';
import {
  assignSharedValue,
  K1_PANEL_TIMING_CONFIG,
  scheduleAfterTransition,
  useRealtimeKeyboardState,
  useSmartKeyboardListShift,
} from '@/components/keyboardSync';
import { preserveStableSignedUrl } from '@/utils/stableSignedUrl';
import { MaMaiAvatar, UserAvatar } from '@/components/UserAvatar';
import type { AvatarKey } from '@/auth/types';
import type { MaMaiTransport } from '@/api/mamai';
import { MaMaiSheet } from '@/mamai/MaMaiSheet';
import {
  ComposerPanelTray,
  type ComposerTrayState,
  MessageComposer,
} from '@/messages/components/MessageComposer';
import {
  INITIAL_COMPOSER_STATE,
} from '@/messages/composerStateMachine';
import {
  resolveListGestureEnd,
  resolveListGestureMove,
} from '@/messages/listGesture';
import {
  buildPartnerCacheKey,
  getCachedPartnerMessages,
  setCachedPartnerMessages,
} from '@/messages/messageCache';
import { BilateralCommunicationModal } from '@/messages/components/BilateralCommunicationModal';
import { SwipeableMessageRow } from '@/messages/components/SwipeableMessageRow';
import { VoiceMessageBubble } from '@/messages/components/VoiceMessageBubble';
import { CameraCaptureModal } from '@/messages/components/CameraCaptureModal';
import { MediaViewerModal } from '@/messages/components/MediaViewerModal';
import {
  PermissionDialog,
  type PermissionScope,
} from '@/messages/components/PermissionDialog';
import type { ConversationTransport, RealtimeMessage } from '@/messages/transport';
import type {
  PrivateVentTransport,
  RecordedAudio,
  VoiceRecorder,
} from '@/privateVent/types';
import { usePrototype } from '@/prototype/PrototypeContext';
import type { CommunicationStatusKind } from '@/prototype/types';
import type { ResponseGuidanceTransport } from '@/responseGuidance/types';
import type { SpeechToTextTransport } from '@/speechToText/types';
import type {
  PartnerStatus,
  PartnerStatusCollection,
  PartnerStatusKind,
  PartnerStatusTransport,
} from '@/status/types';
import { fonts, radius, spacing, ThemeColors, typeScale } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';
import type { TimeMateTheme } from '@/theme/themeTokens';
import { copyToClipboard } from '@/utils/clipboard';
import {
  useDeferredVoicePlayback,
  VoicePlaybackBridge,
} from './useVoicePlayback';
import { MediaPermissionError } from './attachments';
import type { LocalMediaAsset, UploadedAttachment } from './attachments';

function createListSimultaneousGesture(handlers: {
  onBegin: () => void;
  onUpdate: (translationX: number, translationY: number) => void;
  onFinalize: () => void;
}) {
  const nativeListGesture = Gesture.Native();
  const verticalPan = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetY([-10, 10])
    .failOffsetX([-16, 16])
    .simultaneousWithExternalGesture(nativeListGesture)
    .onBegin(() => handlers.onBegin())
    .onUpdate((event) =>
      handlers.onUpdate(event.translationX, event.translationY),
    )
    .onFinalize(() => handlers.onFinalize());
  return Gesture.Simultaneous(nativeListGesture, verticalPan);
}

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

interface ConversationScreenProps {
  transport: ConversationTransport;
  guidanceTransport?: ResponseGuidanceTransport;
  statusTransport?: PartnerStatusTransport;
  mamaiTransport?: MaMaiTransport;
  privateVentTransport?: PrivateVentTransport;
  now?: () => Date;
  statusRefreshMs?: number;
  currentUserId: string;
  currentUserAvatarKey?: AvatarKey;
  currentUserAvatarUrl?: string | null;
  partnerName: string;
  partnerAvatarKey?: AvatarKey;
  partnerAvatarUrl?: string | null;
  filePicker?: () => Promise<UploadedAttachment | null>;
  mediaPicker?: () => Promise<LocalMediaAsset[]>;
  mediaUploader?: (asset: LocalMediaAsset) => Promise<UploadedAttachment>;
  voiceRecorder?: VoiceRecorder;
  voiceUploader?: (audio: RecordedAudio) => Promise<UploadedAttachment>;
  speechToTextTransport?: SpeechToTextTransport;
}

type LoadState = 'loading' | 'ready' | 'error';
type PendingState = 'sending' | 'failed';

interface PendingMessage {
  localId: string;
  idempotencyKey: string;
  content: string;
  replyToId: string | null;
  replyPreview?: string | null;
  state: PendingState;
  createdAtMs: number;
  localMedia?: LocalMediaAsset;
}

function formatReplyPreviewText(message: RealtimeMessage): string {
  if (message.recalled_at) return '引用了一条已撤回的消息';
  if (message.message_type === 'voice') {
    const sec =
      Number(message.metadata?.duration_ms ?? 0) > 0
        ? Math.max(1, Math.round(Number(message.metadata?.duration_ms ?? 0) / 1000))
        : 0;
    return sec > 0 ? `语音 ${sec}″` : '[语音消息]';
  }
  return message.content || '一条附件消息';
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

function newLocalId(): string {
  return `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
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

function getTimestampMs(): number {
  return Date.now();
}

function mergeServerMessages(
  current: RealtimeMessage[],
  incoming: RealtimeMessage[],
): RealtimeMessage[] {
  const byId = new Map(current.map((item) => [item.id, item]));
  incoming.forEach((item) => {
    const existing = byId.get(item.id);
    const prevUrl =
      typeof existing?.metadata?.url === 'string' ? existing.metadata.url : null;
    const nextUrl =
      typeof item.metadata?.url === 'string' ? item.metadata.url : null;
    if (prevUrl && nextUrl) {
      const stableUrl = preserveStableSignedUrl(prevUrl, nextUrl);
      if (stableUrl && stableUrl !== nextUrl) {
        byId.set(item.id, {
          ...item,
          metadata: {
            ...item.metadata,
            url: stableUrl,
          },
        });
        return;
      }
    }
    byId.set(item.id, item);
  });
  return Array.from(byId.values()).sort(
    (first, second) =>
      first.created_at.localeCompare(second.created_at) ||
      first.id.localeCompare(second.id),
  );
}

const ConversationStatusStrip = memo(function ConversationStatusStrip({
  hasStatusTransport,
  remoteStatuses,
  partnerName,
  prototypeExpiresAt,
  now,
  statusRefreshMs,
  onOpenSheet,
}: {
  hasStatusTransport: boolean;
  remoteStatuses: PartnerStatusCollection | null;
  partnerName: string;
  prototypeExpiresAt: string;
  now: () => Date;
  statusRefreshMs: number;
  onOpenSheet: () => void;
}) {
  const { colors: themeColors, isDark, theme } = useTheme();
  const styles = useMemo(
    () => createStyles(themeColors, isDark, theme),
    [themeColors, isDark, theme],
  );
  const [, setStatusClockTick] = useState(0);

  useEffect(() => {
    if (!hasStatusTransport) return undefined;
    const timer = setInterval(
      () => setStatusClockTick((tick) => tick + 1),
      statusRefreshMs,
    );
    return () => clearInterval(timer);
  }, [hasStatusTransport, statusRefreshMs]);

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

  return (
    <View style={styles.statusStrip}>
      <View style={styles.statusCopy}>
        <Ionicons name="alarm-outline" size={16} color={theme.text.accent} />
        <View style={styles.statusTextBlock}>
          {hasStatusTransport ? (
            remotePartnerStatusText || remoteOwnStatusText ? (
              <>
                {remotePartnerStatusText ? (
                  <Text style={styles.statusText}>{remotePartnerStatusText}</Text>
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
              {prototypeExpiresAt === '未设置'
                ? '当前没有设置沟通状态'
                : `会在 ${prototypeExpiresAt} 前回复`}
            </Text>
          )}
        </View>
      </View>
      <Pressable accessibilityRole="button" onPress={onOpenSheet}>
        <Text style={styles.statusAction}>调整</Text>
      </Pressable>
    </View>
  );
});

export function ConversationScreen({
  transport,
  guidanceTransport: _guidanceTransport,
  statusTransport,
  mamaiTransport,
  privateVentTransport: _privateVentTransport,
  now = () => new Date(),
  statusRefreshMs = 30_000,
  currentUserId,
  currentUserAvatarKey,
  currentUserAvatarUrl,
  partnerName,
  partnerAvatarKey,
  partnerAvatarUrl,
  filePicker,
  mediaPicker,
  mediaUploader,
  voiceRecorder,
  voiceUploader,
  speechToTextTransport,
}: ConversationScreenProps) {
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const keyboardMetrics = useKeyboardMetrics();
  const {
    composerDraft,
    setComposerDraft,
    partnerStatus,
    setPartnerStatus,
    clearPartnerStatus,
    refreshCommonMemories,
  } = usePrototype();
  const cacheKey = buildPartnerCacheKey(currentUserId, partnerName);
  const { colors: themeColors, isDark, theme } = useTheme();
  const styles = useMemo(
    () => createStyles(themeColors, isDark, theme),
    [themeColors, isDark, theme],
  );
  const [initialCachedMessages] = useState<RealtimeMessage[] | null>(() =>
    process.env.JEST_WORKER_ID ? null : getCachedPartnerMessages(cacheKey),
  );
  const [messages, setMessages] = useState<RealtimeMessage[]>(
    () => initialCachedMessages ?? [],
  );
  const [pendingMessages, setPendingMessages] = useState<PendingMessage[]>([]);
  const [loadState, setLoadState] = useState<LoadState>(() =>
    initialCachedMessages && initialCachedMessages.length > 0 ? 'ready' : 'loading',
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [, setReadMessageIds] = useState<Set<string>>(() => new Set());
  const [isReconnecting, setIsReconnecting] = useState(false);
  const [isAtBottom, setIsAtBottom] = useState(true);
  const [unreadBelowCount, setUnreadBelowCount] = useState(0);
  const isAtBottomRef = useRef(true);
  const isLoadingOlderRef = useRef(false);
  const initialScrolledRef = useRef(false);
  const pendingScrollToBottomRef = useRef(false);
  const markedReadIds = useRef(new Set<string>());
  const recordingVoiceRef = useRef(false);
  const recordingStartedAt = useRef<number | null>(null);
  const recordingInterval = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingLimitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finishVoiceRef = useRef<(action: 'send' | 'cancel' | 'transcribe') => void>(
    () => undefined,
  );
  const sendDraftRef = useRef<() => void>(() => undefined);
  const startVoiceRef = useRef<() => Promise<boolean>>(async () => false);
  const pickAlbumRef = useRef<() => Promise<void>>(async () => undefined);
  const pickFileRef = useRef<() => Promise<void>>(async () => undefined);
  const lastDurationSecRef = useRef(-1);
  const lastMeteringBucketRef = useRef(-999);
  const [composerDismissSignal, setComposerDismissSignal] = useState(0);
  const [pendingTickNow, setPendingTickNow] = useState(() => Date.now());
  const scrollOffsetYRef = useRef(0);
  const contentHeightRef = useRef(0);
  const prependingSnapshotRef = useRef<{
    offsetY: number;
    contentHeight: number;
  } | null>(null);
  const layoutTransitionUntilRef = useRef(0);
  const wasAtBottomBeforeTransitionRef = useRef(true);
  const isInvertedList = messages.length > 0 || pendingMessages.length > 0;
  const isInvertedRef = useRef(isInvertedList);
  useEffect(() => {
    isInvertedRef.current = isInvertedList;
  }, [isInvertedList]);

  const messageListRef = useRef<{
    scrollToOffset?: (options: { offset: number; animated?: boolean }) => void;
    scrollToEnd: (options?: { animated?: boolean }) => void;
    scrollTo?: (options: { y?: number; animated?: boolean }) => void;
  } | null>(null);
  const [statusSheet, setStatusSheet] = useState(false);
  const [showReplyTimes, setShowReplyTimes] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [messageSheet, setMessageSheet] = useState<RealtimeMessage | null>(null);
  const [popoverAnchor, setPopoverAnchor] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const [replyingTo, setReplyingTo] = useState<RealtimeMessage | null>(null);
  const [editingMessage, setEditingMessage] = useState<RealtimeMessage | null>(null);
  const [composerFocusSignal, setComposerFocusSignal] = useState(0);
  const [copyToast, setCopyToast] = useState(false);
  const [voiceTranscripts, setVoiceTranscripts] = useState<
    Record<string, { status: 'loading' | 'ready' | 'error'; text: string }>
  >({});
  const [messageActionError, setMessageActionError] = useState<string | null>(null);
  const [pendingMessageDeletion, setPendingMessageDeletion] = useState<
    'me' | 'everyone' | null
  >(null);
  const bubbleRefs = useRef<
    Record<
      string,
      {
        measureInWindow?: (
          callback: (x: number, y: number, width: number, height: number) => void,
        ) => void;
      } | null
    >
  >({});
  const copyToastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [recordingVoice, setRecordingVoice] = useState(false);
  const [recordingDurationMs, setRecordingDurationMs] = useState(0);
  const [recordingMetering, setRecordingMetering] = useState(-45);
  const [cameraVisible, setCameraVisible] = useState(false);
  const [permissionScope, setPermissionScope] = useState<PermissionScope | null>(null);
  const [voicePlaybackReady, setVoicePlaybackReady] = useState(() =>
    Boolean(process.env.JEST_WORKER_ID),
  );
  useEffect(() => {
    if (process.env.JEST_WORKER_ID) return undefined;
    return scheduleAfterTransition(() => {
      setVoicePlaybackReady(true);
    }, 280);
  }, []);
  const {
    player: voicePlayer,
    status: voicePlayerStatus,
    onPlaybackChange: handleVoicePlaybackChange,
  } = useDeferredVoicePlayback(voicePlaybackReady);
  const [playingVoiceId, setPlayingVoiceId] = useState<string | null>(null);
  const effectivePlayingVoiceId = voicePlayerStatus.didJustFinish
    ? null
    : playingVoiceId;
  const [mediaViewer, setMediaViewer] = useState<{
    kind: 'image' | 'video';
    url: string;
  } | null>(null);
  const [mamaiSheetVisible, setMaMaiSheetVisible] = useState(false);
  const [mamaiAnchorMessage, setMaMaiAnchorMessage] =
    useState<RealtimeMessage | null>(null);
  const [bilateralVisible, setBilateralVisible] = useState(false);
  const [hasUnreadStateCard, setHasUnreadStateCard] = useState(false);
  const [unsealingCapsuleId, setUnsealingCapsuleId] = useState<string | null>(null);
  const [unsealScale] = useState(() => new Animated.Value(0.92));
  const unsealingCapsule = unsealingCapsuleId
    ? messages.find((item) => item.id === unsealingCapsuleId) ?? null
    : null;

  const openCapsuleModal = (message: RealtimeMessage) => {
    setUnsealingCapsuleId(message.id);
    if (process.env.JEST_WORKER_ID) {
      unsealScale.setValue(1);
      return;
    }
    unsealScale.setValue(0.9);
    Animated.spring(unsealScale, {
      toValue: 1,
      friction: 6,
      tension: 90,
      useNativeDriver: true,
    }).start();
  };

  const closeCapsuleModal = () => {
    if (unsealingCapsule && effectivePlayingVoiceId === unsealingCapsule.id) {
      voicePlayer.pause();
      setPlayingVoiceId(null);
    }
    setUnsealingCapsuleId(null);
  };
  const [remoteStatuses, setRemoteStatuses] =
    useState<PartnerStatusCollection | null>(null);
  const currentTime = now();
  const activeOwnStatus = activePartnerCommunicationStatus(
    remoteStatuses?.mine ?? null,
    currentTime,
  );

  const loadMessages = useCallback(async () => {
    try {
      const page = await transport.loadPage();
      if (!initialScrolledRef.current || isAtBottomRef.current) {
        initialScrolledRef.current = true;
        pendingScrollToBottomRef.current = true;
      }
      setMessages((current) => {
        const merged = mergeServerMessages(current, page.items);
        setCachedPartnerMessages(cacheKey, merged);
        return merged;
      });
      setNextCursor(page.next_cursor);
      setLoadError(null);
      setLoadState('ready');
    } catch {
      setLoadError('暂时无法加载对话，请检查网络后重试。');
      setLoadState('error');
    }
  }, [cacheKey, transport]);

  useEffect(() => {
    if (process.env.JEST_WORKER_ID) {
      void Promise.resolve().then(loadMessages);
      return undefined;
    }
    return scheduleAfterTransition(() => {
      void loadMessages();
    });
  }, [loadMessages]);

  useEffect(() => {
    if (!statusTransport) return undefined;
    let active = true;
    const run = () => {
      void statusTransport
        .load()
        .then((statuses) => {
          if (active) setRemoteStatuses(statuses);
        })
        .catch(() => {
          if (active) setRemoteStatuses(null);
        });
    };
    if (process.env.JEST_WORKER_ID) {
      run();
      return () => {
        active = false;
      };
    }
    const cancelSchedule = scheduleAfterTransition(run);
    return () => {
      active = false;
      cancelSchedule();
    };
  }, [statusTransport]);

  useEffect(() => {
    if (process.env.JEST_WORKER_ID) {
      return transport.subscribe({
        onMessage: (serverMessage) => {
          if (
            serverMessage.sender_id !== currentUserId &&
            serverMessage.metadata?.bilateral_kind === 'accept'
          ) {
            setBilateralVisible(true);
          }
          if (serverMessage.sender_id === currentUserId) {
            setPendingMessages((current) => {
              let removed = false;
              return current.filter((item) => {
                if (
                  !removed &&
                  item.state === 'sending' &&
                  !item.localMedia &&
                  item.content === serverMessage.content &&
                  (item.replyToId ?? null) === (serverMessage.reply_to?.id ?? null)
                ) {
                  removed = true;
                  return false;
                }
                return true;
              });
            });
          }
          setMessages((current) => {
            const alreadyExists = current.some(
              (item) => item.id === serverMessage.id,
            );
            if (
              !alreadyExists &&
              serverMessage.sender_id !== currentUserId &&
              !isAtBottomRef.current
            ) {
              setUnreadBelowCount((count) => count + 1);
            } else if (
              serverMessage.sender_id === currentUserId ||
              isAtBottomRef.current
            ) {
              pendingScrollToBottomRef.current = true;
            }
            return mergeServerMessages(current, [serverMessage]);
          });
        },
        onRead: (read) => {
          setReadMessageIds((current) => {
            const next = new Set(current);
            next.add(read.message_id);
            return next;
          });
        },
        onRelationshipStateCard: () => {
          setHasUnreadStateCard(true);
        },
        onConnected: () => {
          setIsReconnecting(false);
          void loadMessages();
        },
        onDisconnected: () => {
          setIsReconnecting(true);
        },
      });
    }
    let unsubscribe: (() => void) | undefined;
    const cancelSchedule = scheduleAfterTransition(() => {
      unsubscribe = transport.subscribe({
        onMessage: (serverMessage) => {
          if (
            serverMessage.sender_id !== currentUserId &&
            serverMessage.metadata?.bilateral_kind === 'accept'
          ) {
            setBilateralVisible(true);
          }
          if (serverMessage.sender_id === currentUserId) {
            setPendingMessages((current) => {
              let removed = false;
              return current.filter((item) => {
                if (
                  !removed &&
                  item.state === 'sending' &&
                  !item.localMedia &&
                  item.content === serverMessage.content &&
                  (item.replyToId ?? null) === (serverMessage.reply_to?.id ?? null)
                ) {
                  removed = true;
                  return false;
                }
                return true;
              });
            });
          }
          setMessages((current) => {
            const alreadyExists = current.some(
              (item) => item.id === serverMessage.id,
            );
            if (
              !alreadyExists &&
              serverMessage.sender_id !== currentUserId &&
              !isAtBottomRef.current
            ) {
              setUnreadBelowCount((count) => count + 1);
            } else if (
              serverMessage.sender_id === currentUserId ||
              isAtBottomRef.current
            ) {
              pendingScrollToBottomRef.current = true;
            }
            const merged = mergeServerMessages(current, [serverMessage]);
            setCachedPartnerMessages(cacheKey, merged);
            return merged;
          });
        },
        onRead: (read) => {
          setReadMessageIds((current) => {
            const next = new Set(current);
            next.add(read.message_id);
            return next;
          });
        },
        onRelationshipStateCard: () => {
          setHasUnreadStateCard(true);
        },
        onConnected: () => {
          setIsReconnecting(false);
          void loadMessages();
        },
        onDisconnected: () => {
          setIsReconnecting(true);
        },
      });
    });
    return () => {
      cancelSchedule();
      unsubscribe?.();
    };
  }, [cacheKey, currentUserId, loadMessages, transport]);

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
    isLoadingOlderRef.current = true;
    prependingSnapshotRef.current = {
      offsetY: scrollOffsetYRef.current,
      contentHeight: contentHeightRef.current,
    };
    setIsLoadingOlder(true);
    try {
      const page = await transport.loadPage(nextCursor);
      setMessages((current) => mergeServerMessages(current, page.items));
      setNextCursor(page.next_cursor);
      setLoadError(null);
    } catch {
      prependingSnapshotRef.current = null;
      setLoadError('更早的消息暂时无法加载，请稍后重试');
    } finally {
      isLoadingOlderRef.current = false;
      setIsLoadingOlder(false);
    }
  };

  const openMessagePopover = (message: RealtimeMessage) => {
    setMessageActionError(null);
    setPopoverAnchor(null);
    setMessageSheet(message);
    const node = bubbleRefs.current[message.id];
    if (typeof node?.measureInWindow === 'function') {
      node.measureInWindow((x, y, width, height) => {
        if (width > 0 && height > 0) {
          setPopoverAnchor({ x, y, width, height });
        }
      });
    }
  };

  const handleCopyText = (text: string) => {
    if (!text) return;
    void copyToClipboard(text);
    setCopyToast(true);
    if (copyToastTimer.current) clearTimeout(copyToastTimer.current);
    copyToastTimer.current = setTimeout(() => setCopyToast(false), 1600);
  };

  const handleCopyMessage = (message: RealtimeMessage) => {
    const text =
      message.message_type === 'capsule'
        ? '一枚封存的情感胶囊'
        : message.content || '';
    handleCopyText(text);
    setMessageSheet(null);
  };

  const handleTranscribeVoiceMessage = async (message: RealtimeMessage) => {
    setMessageSheet(null);
    setMessageActionError(null);
    setVoiceTranscripts((current) => ({
      ...current,
      [message.id]: { status: 'loading', text: '' },
    }));
    try {
      let text = '';
      if (transport.transcribeVoiceMessage) {
        const res = await transport.transcribeVoiceMessage(message.id);
        text = res.transcript.trim();
      } else if (typeof message.metadata?.transcript === 'string') {
        text = message.metadata.transcript.trim();
      }
      if (!text) {
        throw new Error('Empty transcript');
      }
      setVoiceTranscripts((current) => ({
        ...current,
        [message.id]: { status: 'ready', text },
      }));
    } catch {
      setVoiceTranscripts((current) => ({
        ...current,
        [message.id]: { status: 'error', text: '语音暂时没能转成文字' },
      }));
    }
  };

  const startInlineEdit = (message: RealtimeMessage) => {
    setMessageActionError(null);
    setReplyingTo(null);
    setEditingMessage(message);
    setComposerDraft(message.content);
    setMessageSheet(null);
    setComposerFocusSignal((v) => v + 1);
  };

  const startQuoteReply = (message: RealtimeMessage) => {
    setEditingMessage(null);
    setReplyingTo(message);
    setMessageSheet(null);
    setMessageActionError(null);
    setComposerFocusSignal((v) => v + 1);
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

  const pinScrollToBottom = useCallback((animated = false) => {
    isAtBottomRef.current = true;
    pendingScrollToBottomRef.current = true;
    setIsAtBottom(true);
    setUnreadBelowCount(0);
    if (
      isInvertedRef.current &&
      typeof messageListRef.current?.scrollToOffset === 'function'
    ) {
      messageListRef.current.scrollToOffset({ offset: 0, animated });
    } else {
      messageListRef.current?.scrollToEnd({ animated });
    }
  }, []);

  const submitPendingMessage = async (pending: PendingMessage) => {
    setPendingMessages((current) =>
      current.map((item) =>
        item.localId === pending.localId ? { ...item, state: 'sending' } : item,
      ),
    );
    try {
      const serverMessage =
        pending.replyToId && transport.sendRichMessage
          ? await transport.sendRichMessage(
              {
                content: pending.content,
                reply_to_id: pending.replyToId,
              },
              pending.idempotencyKey,
            )
          : await transport.sendMessage(pending.content, pending.idempotencyKey);
      pinScrollToBottom(false);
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

  const scrollToBottom = useCallback(() => {
    pinScrollToBottom(true);
  }, [pinScrollToBottom]);

  useEffect(() => {
    if (
      loadState === 'ready' &&
      !isLoadingOlder &&
      (pendingScrollToBottomRef.current || isAtBottomRef.current)
    ) {
      pendingScrollToBottomRef.current = false;
      const scrollNow = () => {
        if (
          isInvertedRef.current &&
          typeof messageListRef.current?.scrollToOffset === 'function'
        ) {
          messageListRef.current.scrollToOffset({ offset: 0, animated: false });
        } else {
          messageListRef.current?.scrollToEnd({ animated: false });
        }
      };
      scrollNow();
      const frame = requestAnimationFrame(() => {
        if (
          !isLoadingOlderRef.current &&
          (pendingScrollToBottomRef.current || isAtBottomRef.current)
        ) {
          scrollNow();
        }
      });
      return () => cancelAnimationFrame(frame);
    }
    return undefined;
  }, [isLoadingOlder, loadState, messages.length, pendingMessages.length]);

  const handleListScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { layoutMeasurement, contentOffset, contentSize } = event.nativeEvent;
      scrollOffsetYRef.current = contentOffset.y;
      const atBottom = isInvertedRef.current
        ? contentOffset.y <= 48
        : contentSize.height - (contentOffset.y + layoutMeasurement.height) <= 48;
      if (
        !atBottom &&
        Date.now() < layoutTransitionUntilRef.current &&
        wasAtBottomBeforeTransitionRef.current
      ) {
        return;
      }
      if (atBottom) {
        wasAtBottomBeforeTransitionRef.current = true;
      }
      if (isAtBottomRef.current !== atBottom) {
        isAtBottomRef.current = atBottom;
        setIsAtBottom(atBottom);
      }
      if (atBottom) {
        setUnreadBelowCount((count) => (count === 0 ? count : 0));
      }
    },
    [],
  );

  const sendComposerDraft = () => {
    const content = composerDraft.trim();
    if (!content) return;
    if (editingMessage) {
      if (!transport.editMessage) {
        setMessageActionError('当前不支持修改这条消息');
        return;
      }
      const targetId = editingMessage.id;
      setMessageActionError(null);
      void transport
        .editMessage(targetId, content)
        .then((updated) => {
          applyUpdatedMessage(updated);
          setEditingMessage(null);
          setComposerDraft('');
        })
        .catch(() => {
          setMessageActionError('消息没有修改成功，请稍后重试');
        });
      return;
    }
    const createdAtMs = getTimestampMs();
    const pending: PendingMessage = {
      localId: newLocalId(),
      idempotencyKey: newIdempotencyKey(),
      content,
      replyToId: replyingTo?.id ?? null,
      replyPreview: replyingTo ? formatReplyPreviewText(replyingTo) : null,
      state: 'sending',
      createdAtMs,
    };
    setPendingTickNow(createdAtMs);
    setComposerDraft('');
    setReplyingTo(null);
    pinScrollToBottom(true);
    setPendingMessages((current) => [...current, pending]);
    void submitPendingMessage(pending);
  };

  const toggleVoicePlayback = (message: RealtimeMessage) => {
    const url = message.metadata?.url;
    if (typeof url !== 'string') return;
    if (effectivePlayingVoiceId === message.id) {
      if (voicePlayerStatus.playing) {
        voicePlayer.pause();
        setPlayingVoiceId(null);
      } else {
        voicePlayer.play();
        setPlayingVoiceId(message.id);
      }
      return;
    }
    voicePlayer.replace(url);
    voicePlayer.play();
    setPlayingVoiceId(message.id);
  };

  const applyUpdatedMessage = (message: RealtimeMessage) => {
    setMessages((current) => mergeServerMessages(current, [message]));
  };

  const toggleMessageFavorite = async (message: RealtimeMessage) => {
    if (!transport.setFavorite) return;
    setMessageActionError(null);
    try {
      const updated = await transport.setFavorite(message.id, !message.favorite);
      applyUpdatedMessage(updated);
      await refreshCommonMemories();
      setMessageSheet(null);
    } catch {
      setMessageActionError('收藏状态没有保存成功，请稍后重试');
    }
  };

  const deleteSelectedMessage = async (scope: 'me' | 'everyone') => {
    if (!messageSheet || !transport.deleteMessage) return;
    setMessageActionError(null);
    try {
      await transport.deleteMessage(messageSheet.id, scope);
      if (scope === 'me') {
        setMessages((current) =>
          current.filter((message) => message.id !== messageSheet.id),
        );
      }
      setMessageSheet(null);
    } catch {
      setMessageActionError('消息没有删除成功，请稍后重试');
    }
  };

  const sendUploadedAttachment = useCallback(async (attachment: UploadedAttachment) => {
    if (!transport.sendRichMessage) return;
    const pending: PendingMessage = {
      localId: newLocalId(),
      idempotencyKey: newIdempotencyKey(),
      content: '',
      replyToId: replyingTo?.id ?? null,
      replyPreview: replyingTo ? formatReplyPreviewText(replyingTo) : null,
      state: 'sending',
      createdAtMs: getTimestampMs(),
    };
    pinScrollToBottom(true);
    setPendingMessages((current) => [...current, pending]);
    setReplyingTo(null);
    try {
      const message = await transport.sendRichMessage(
        {
          content: '',
          message_type: attachment.message_type,
          metadata: attachment.metadata,
          reply_to_id: pending.replyToId,
        },
        pending.idempotencyKey,
      );
      pinScrollToBottom(false);
      setMessages((current) => mergeServerMessages(current, [message]));
      setPendingMessages((current) =>
        current.filter((item) => item.localId !== pending.localId),
      );
    } catch {
      setPendingMessages((current) =>
        current.filter((item) => item.localId !== pending.localId),
      );
      throw new Error('Attachment message failed');
    }
  }, [pinScrollToBottom, replyingTo, transport]);

  const submitPendingMedia = async (pending: PendingMessage): Promise<boolean> => {
    if (!pending.localMedia || !mediaUploader || !transport.sendRichMessage) {
      return false;
    }
    setPendingMessages((current) => {
      const next = { ...pending, state: 'sending' as const };
      return current.some((item) => item.localId === pending.localId)
        ? current.map((item) => (item.localId === pending.localId ? next : item))
        : [...current, next];
    });
    try {
      const attachment = await mediaUploader(pending.localMedia);
      const message = await transport.sendRichMessage(
        {
          content: '',
          message_type: attachment.message_type,
          metadata: attachment.metadata,
          reply_to_id: pending.replyToId,
        },
        pending.idempotencyKey,
      );
      pinScrollToBottom(false);
      setMessages((current) => mergeServerMessages(current, [message]));
      setPendingMessages((current) =>
        current.filter((item) => item.localId !== pending.localId),
      );
      return true;
    } catch {
      setPendingMessages((current) =>
        current.map((item) =>
          item.localId === pending.localId ? { ...item, state: 'failed' } : item,
        ),
      );
      return false;
    }
  };

  const sendLocalMedia = async (asset: LocalMediaAsset): Promise<boolean> => {
    const pending: PendingMessage = {
      localId: newLocalId(),
      idempotencyKey: newIdempotencyKey(),
      content: '',
      replyToId: replyingTo?.id ?? null,
      replyPreview: replyingTo ? formatReplyPreviewText(replyingTo) : null,
      state: 'sending',
      createdAtMs: getTimestampMs(),
      localMedia: asset,
    };
    setReplyingTo(null);
    pinScrollToBottom(true);
    return submitPendingMedia(pending);
  };

  const uploadAndSendMedia = async (asset: LocalMediaAsset) => {
    const sent = await sendLocalMedia(asset);
    if (!sent) throw new Error('Media message failed');
  };

  const pickAlbum = async () => {
    if (!mediaPicker || !mediaUploader || uploadingAttachment) return;
    setAttachmentError(null);
    setUploadingAttachment(true);
    try {
      const assets = await mediaPicker();
      if (assets.length === 0) return;
      let failed = 0;
      for (const asset of assets) {
        try {
          await uploadAndSendMedia(asset);
        } catch {
          failed += 1;
        }
      }
      if (failed > 0) {
        setAttachmentError(
          failed === assets.length
            ? '照片或视频没有发送成功，请稍后重试。'
            : `有 ${failed} 个照片或视频没有发送成功，其余内容已发出。`,
        );
      }
    } catch (error) {
      if (error instanceof MediaPermissionError) setPermissionScope('library');
      else setAttachmentError('照片或视频没有发送成功，请稍后重试。');
    } finally {
      setUploadingAttachment(false);
    }
  };

  const pickFile = async () => {
    if (!filePicker || uploadingAttachment) return;
    setAttachmentError(null);
    setUploadingAttachment(true);
    try {
      const attachment = await filePicker();
      if (attachment) await sendUploadedAttachment(attachment);
    } catch {
      setAttachmentError('文件没有发送成功，请稍后重试。');
    } finally {
      setUploadingAttachment(false);
    }
  };

  const sendCameraMedia = async (asset: LocalMediaAsset) => {
    if (!mediaUploader || uploadingAttachment) return;
    setAttachmentError(null);
    setUploadingAttachment(true);
    try {
      await uploadAndSendMedia(asset);
    } catch {
      setAttachmentError('刚拍摄的内容没有发送成功，请稍后重试。');
    } finally {
      setUploadingAttachment(false);
    }
  };

  const clearRecordingTimers = useCallback(() => {
    if (recordingInterval.current) clearInterval(recordingInterval.current);
    if (recordingLimitTimer.current) clearTimeout(recordingLimitTimer.current);
    recordingInterval.current = null;
    recordingLimitTimer.current = null;
  }, []);

  const finishVoiceRecording = useCallback(async (
    action: 'send' | 'cancel' | 'transcribe',
  ) => {
    if (!recordingVoiceRef.current || !voiceRecorder) return;
    recordingVoiceRef.current = false;
    clearRecordingTimers();
    const elapsed = recordingStartedAt.current
      ? Date.now() - recordingStartedAt.current
      : recordingDurationMs;
    recordingStartedAt.current = null;
    setRecordingVoice(false);
    setRecordingDurationMs(0);
    setRecordingMetering(-45);
    setAttachmentError(null);

    if (action === 'cancel') {
      await voiceRecorder.cancel();
      return;
    }

    let audio: RecordedAudio;
    try {
      audio = await voiceRecorder.stop();
    } catch {
      setAttachmentError('录音没有保存成功，请重试。');
      return;
    }

    const effectiveDurationMs = Math.max(audio.duration_ms, elapsed);
    if (effectiveDurationMs < 1000) {
      await voiceRecorder.discard(audio);
      setAttachmentError('说话时间太短。');
      return;
    }
    const normalizedAudio: RecordedAudio = {
      ...audio,
      duration_ms: effectiveDurationMs,
    };

    if (action === 'transcribe') {
      if (!speechToTextTransport) {
        await voiceRecorder.discard(audio);
        setAttachmentError('语音转文字服务暂时不可用。');
        return;
      }
      setUploadingAttachment(true);
      try {
        const result = await speechToTextTransport.transcribe(
          normalizedAudio,
          () => undefined,
        );
        setComposerDraft(result.transcript);
      } catch {
        setAttachmentError('语音没有转成文字，请重试。');
      } finally {
        await voiceRecorder.discard(audio);
        setUploadingAttachment(false);
      }
      return;
    }

    if (!voiceUploader) {
      await voiceRecorder.discard(audio);
      setAttachmentError('语音消息暂时不可用。');
      return;
    }

    setUploadingAttachment(true);
    try {
      await sendUploadedAttachment(await voiceUploader(normalizedAudio));
    } catch {
      setAttachmentError('语音消息没有发送成功，请稍后重试。');
    } finally {
      await voiceRecorder.discard(audio);
      setUploadingAttachment(false);
    }
  }, [
    clearRecordingTimers,
    recordingDurationMs,
    sendUploadedAttachment,
    setComposerDraft,
    speechToTextTransport,
    voiceRecorder,
    voiceUploader,
  ]);
  useEffect(() => {
    finishVoiceRef.current = (action) => {
      void finishVoiceRecording(action);
    };
  }, [finishVoiceRecording]);

  const startVoiceRecording = async (): Promise<boolean> => {
    if (!voiceRecorder) return false;
    setAttachmentError(null);
    const granted = await voiceRecorder.requestPermission();
    if (!granted) {
      setPermissionScope('microphone');
      return false;
    }
    await voiceRecorder.start();
    recordingVoiceRef.current = true;
    recordingStartedAt.current = getTimestampMs();
    lastDurationSecRef.current = 0;
    lastMeteringBucketRef.current = -45;
    setRecordingVoice(true);
    setRecordingDurationMs(0);
    setRecordingMetering(-45);
    if (recordingInterval.current) clearInterval(recordingInterval.current);
    recordingInterval.current = setInterval(() => {
      if (!recordingVoiceRef.current || !recordingStartedAt.current) return;
      const status = voiceRecorder.getStatus?.();
      const elapsed = status?.duration_ms ?? getTimestampMs() - recordingStartedAt.current;
      const elapsedSec = Math.floor(elapsed / 1000);
      if (elapsedSec !== lastDurationSecRef.current) {
        lastDurationSecRef.current = elapsedSec;
        setRecordingDurationMs(elapsed);
      }
      if (typeof status?.metering === 'number') {
        const bucket = Math.round(status.metering / 4) * 4;
        if (bucket !== lastMeteringBucketRef.current) {
          lastMeteringBucketRef.current = bucket;
          setRecordingMetering(bucket);
        }
      }
    }, 250);
    recordingLimitTimer.current = setTimeout(() => {
      finishVoiceRef.current('send');
    }, 60_000);
    return true;
  };

  useEffect(() => {
    sendDraftRef.current = sendComposerDraft;
    startVoiceRef.current = startVoiceRecording;
    pickAlbumRef.current = pickAlbum;
    pickFileRef.current = pickFile;
  });

  const handleSendDraft = useCallback(() => sendDraftRef.current(), []);
  const handleVoiceStart = useCallback(() => startVoiceRef.current(), []);
  const handleVoiceRelease = useCallback(() => finishVoiceRef.current('send'), []);
  const handleVoiceCancel = useCallback(() => finishVoiceRef.current('cancel'), []);
  const handleVoiceTranscribe = useCallback(
    () => finishVoiceRef.current('transcribe'),
    [],
  );
  const handleAlbum = useCallback(() => void pickAlbumRef.current(), []);
  const handleCamera = useCallback(() => setCameraVisible(true), []);
  const handleFile = useCallback(() => void pickFileRef.current(), []);
  const handleStatus = useCallback(() => {
    setStatusError(null);
    setShowReplyTimes(false);
    setStatusSheet(true);
  }, [setShowReplyTimes, setStatusSheet]);
  const { height: imeHeight, progress: imeProgress } = useRealtimeKeyboardState();
  const panelOffset = useSharedValue(0);
  const {
    composerShiftStyle,
    listShiftStyle,
    onListLayout,
    onListContentSizeChange,
    reportItemHeight,
    pruneMeasuredItems,
  } = useSmartKeyboardListShift(imeHeight, panelOffset, insets.bottom);
  const [bilateralChoiceVisible, setBilateralChoiceVisible] = useState(false);
  const [bilateralMode, setBilateralMode] = useState<'solo' | 'invited'>('solo');
  const [trayState, setTrayState] = useState<ComposerTrayState>({
    state: INITIAL_COMPOSER_STATE,
    emojiMounted: false,
  });
  const composerMode = trayState.state.mode;
  const insertEmojiRef = useRef<(emoji: string) => void>(() => undefined);
  const closePanelRef = useRef<() => void>(() => undefined);
  const handleEmojiInsertReady = useCallback((fn: (emoji: string) => void) => {
    insertEmojiRef.current = fn;
  }, []);
  const handleClosePanelReady = useCallback((fn: () => void) => {
    closePanelRef.current = fn;
  }, []);

  const dismissComposerAndKeyboard = useCallback(() => {
    setComposerDismissSignal((n) => n + 1);
    assignSharedValue(
      panelOffset,
      process.env.JEST_WORKER_ID ? 0 : withTiming(0, K1_PANEL_TIMING_CONFIG),
    );
    Keyboard.dismiss();
  }, [panelOffset]);

  const touchGestureRef = useRef<{
    x: number;
    y: number;
    wasAtBottom: boolean;
    moved: boolean;
    isHorizontal: boolean;
    triggered: boolean;
  } | null>(null);

  const hasOpenInput =
    keyboardMetrics.visible || composerMode !== 'none';
  const panStartRef = useRef<{ wasAtBottom: boolean; triggered: boolean } | null>(
    null,
  );
  const panContextRef = useRef({
    hasOpenInput: false,
    keyboardVisible: false,
    openKeyboard: () => undefined as void,
    dismissAll: () => undefined as void,
  });

  useEffect(() => {
    panContextRef.current = {
      hasOpenInput,
      keyboardVisible: keyboardMetrics.visible,
      openKeyboard: () => setComposerFocusSignal((n) => n + 1),
      dismissAll: dismissComposerAndKeyboard,
    };
  }, [dismissComposerAndKeyboard, hasOpenInput, keyboardMetrics.visible]);

  const handlePanBegin = useCallback(() => {
    panStartRef.current = {
      wasAtBottom: isAtBottomRef.current,
      triggered: false,
    };
  }, []);

  const handlePanUpdate = useCallback(
    (translationX: number, translationY: number) => {
      const current = panStartRef.current;
      if (!current || current.triggered) return;
      const ctx = panContextRef.current;
      const action = resolveListGestureMove({
        wasAtBottom: current.wasAtBottom,
        dx: translationX,
        dy: translationY,
        hasOpenInput: ctx.hasOpenInput,
        keyboardAlreadyOpen: ctx.keyboardVisible,
      });
      if (action === 'open_keyboard') {
        current.triggered = true;
        ctx.openKeyboard();
      } else if (action === 'dismiss_all') {
        current.triggered = true;
        ctx.dismissAll();
      }
    },
    [],
  );

  const handlePanFinalize = useCallback(() => {
    panStartRef.current = null;
  }, []);

  const listSimultaneousGesture = useMemo(
    () =>
      // Gesture callbacks only run after mount, never during render.
      // eslint-disable-next-line react-hooks/refs
      createListSimultaneousGesture({
        onBegin: handlePanBegin,
        onUpdate: handlePanUpdate,
        onFinalize: handlePanFinalize,
      }),
    [handlePanBegin, handlePanFinalize, handlePanUpdate],
  );

  const handleListTouchStart = useCallback(
    (event: GestureResponderEvent) => {
      const { pageX, pageY } = event.nativeEvent;
      touchGestureRef.current = {
        x: pageX,
        y: pageY,
        wasAtBottom: isAtBottomRef.current,
        moved: false,
        isHorizontal: false,
        triggered: false,
      };
    },
    [],
  );

  const handleListTouchMove = useCallback(
    (event: GestureResponderEvent) => {
      const current = touchGestureRef.current;
      if (!current || current.triggered) return;
      const dx = event.nativeEvent.pageX - current.x;
      const dy = event.nativeEvent.pageY - current.y;
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        current.isHorizontal = true;
        return;
      }
      if (Math.abs(dy) >= 8) {
        current.moved = true;
      }
      const action = resolveListGestureMove({
        wasAtBottom: current.wasAtBottom,
        dx,
        dy,
        hasOpenInput,
        keyboardAlreadyOpen: keyboardMetrics.visible,
      });
      if (action === 'open_keyboard') {
        current.triggered = true;
        setComposerFocusSignal((n) => n + 1);
      } else if (action === 'dismiss_all') {
        current.triggered = true;
        dismissComposerAndKeyboard();
      }
    },
    [dismissComposerAndKeyboard, hasOpenInput, keyboardMetrics.visible],
  );

  const handleListTouchEnd = useCallback(() => {
    const current = touchGestureRef.current;
    touchGestureRef.current = null;
    if (!current) return;
    const action = resolveListGestureEnd({
      moved: current.moved,
      isHorizontal: current.isHorizontal,
      alreadyTriggered: current.triggered,
      hasOpenInput,
    });
    if (action === 'dismiss_all') {
      dismissComposerAndKeyboard();
    }
  }, [dismissComposerAndKeyboard, hasOpenInput]);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const sub = Keyboard.addListener(showEvent, () => {
      setMessageSheet(null);
      setMessageActionError(null);
    });
    return () => sub.remove();
  }, []);

  const hasActiveTextSending = pendingMessages.some(
    (item) => item.state === 'sending' && !item.localMedia,
  );
  useEffect(() => {
    if (!hasActiveTextSending || process.env.JEST_WORKER_ID) return undefined;
    const timer = setInterval(() => {
      setPendingTickNow(Date.now());
    }, 120);
    return () => clearInterval(timer);
  }, [hasActiveTextSending]);

  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (messageSheet !== null) {
        setMessageSheet(null);
        setMessageActionError(null);
        return true;
      }
      if (composerMode !== 'none' || keyboardMetrics.visible) {
        dismissComposerAndKeyboard();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [
    composerMode,
    dismissComposerAndKeyboard,
    keyboardMetrics.visible,
    messageSheet,
  ]);

  const prevLayoutMetricsRef = useRef({
    mode: composerMode,
    visible: keyboardMetrics.visible,
    height: keyboardMetrics.height,
  });

  useEffect(() => {
    const prev = prevLayoutMetricsRef.current;
    const changed =
      prev.mode !== composerMode ||
      prev.visible !== keyboardMetrics.visible ||
      prev.height !== keyboardMetrics.height;
    prevLayoutMetricsRef.current = {
      mode: composerMode,
      visible: keyboardMetrics.visible,
      height: keyboardMetrics.height,
    };
    if (!changed) return;
    if (isAtBottomRef.current) {
      wasAtBottomBeforeTransitionRef.current = true;
      layoutTransitionUntilRef.current = Date.now() + 360;
      pendingScrollToBottomRef.current = true;
    } else {
      wasAtBottomBeforeTransitionRef.current = false;
    }
  }, [composerMode, keyboardMetrics.height, keyboardMetrics.visible]);

  const sendBilateralControlMessage = useCallback(
    async (
      content: string,
      metadata: Record<string, unknown>,
    ): Promise<RealtimeMessage> => {
      const idempotencyKey = newIdempotencyKey();
      const serverMessage = transport.sendRichMessage
        ? await transport.sendRichMessage(
            { content, message_type: 'text', metadata },
            idempotencyKey,
          )
        : await transport.sendMessage(content, idempotencyKey);
      pinScrollToBottom(true);
      setMessages((current) => mergeServerMessages(current, [serverMessage]));
      return serverMessage;
    },
    [pinScrollToBottom, transport],
  );

  const handleInitiateBilateral = () => {
    setAttachmentError(null);
    setBilateralChoiceVisible(true);
  };

  const handleEnterBilateralSolo = () => {
    setBilateralChoiceVisible(false);
    setBilateralMode('solo');
    setBilateralVisible(true);
  };

  const handleInviteBilateralPartner = () => {
    setBilateralChoiceVisible(false);
    setBilateralMode('invited');
    setBilateralVisible(true);
    void sendBilateralControlMessage(
      '发起了一次双边温和沟通邀请，希望由麦麦帮我们把话说得更柔和清晰',
      { bilateral_kind: 'invite', bilateral_session_id: newLocalId() },
    ).catch(() => {
      setAttachmentError('双边沟通邀请没能发出，请稍后重试。');
    });
  };

  function handleAcceptBilateral(inviteMessage: RealtimeMessage) {
    setBilateralMode('invited');
    setBilateralVisible(true);
    void sendBilateralControlMessage('已同意开启麦麦双边温和沟通', {
      bilateral_kind: 'accept',
      bilateral_session_id:
        inviteMessage.metadata?.bilateral_session_id ?? inviteMessage.id,
    }).catch(() => undefined);
  }

  const handleSendBilateralMessage = useCallback(
    async (
      content: string,
      mode: 'recommended' | 'edited' | 'original',
    ) => {
      await sendBilateralControlMessage(content, {
        bilateral_kind: 'relay',
        relay_mode: mode,
      });
    },
    [sendBilateralControlMessage],
  );

  const handleSendBilateralVoice = useCallback(
    async (audio: RecordedAudio) => {
      if (!voiceUploader || !transport.sendRichMessage) {
        throw new Error('语音上传暂不可用');
      }
      const uploaded = await voiceUploader(audio);
      const serverMessage = await transport.sendRichMessage(
        {
          content: '',
          message_type: uploaded.message_type,
          metadata: uploaded.metadata,
        },
        newLocalId(),
      );
      pinScrollToBottom();
      setMessages((current) => mergeServerMessages(current, [serverMessage]));
    },
    [pinScrollToBottom, transport, voiceUploader],
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void loadMessages();
      } else if (recordingVoiceRef.current) {
        finishVoiceRef.current('cancel');
      }
    });
    return () => subscription.remove();
  }, [loadMessages]);

  useEffect(
    () => () => {
      clearRecordingTimers();
      if (copyToastTimer.current) clearTimeout(copyToastTimer.current);
      if (recordingVoiceRef.current) {
        recordingVoiceRef.current = false;
        void voiceRecorder?.cancel();
      }
    },
    [clearRecordingTimers, voiceRecorder],
  );

  type ConversationListItem =
    | { kind: 'server'; key: string; message: RealtimeMessage }
    | { kind: 'pending'; key: string; pending: PendingMessage }
    | { kind: 'time_divider'; key: string; label: string };

  const chatListItems = useMemo<ConversationListItem[]>(() => {
    const items: ConversationListItem[] = [];
    for (let i = pendingMessages.length - 1; i >= 0; i -= 1) {
      const pending = pendingMessages[i];
      items.push({ kind: 'pending', key: pending.localId, pending });
    }
    const FIVE_MINUTES_MS = 5 * 60 * 1000;
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const msg = messages[i];
      items.push({ kind: 'server', key: msg.id, message: msg });
      const prev = i > 0 ? messages[i - 1] : null;
      const currMs = Date.parse(msg.created_at);
      const prevMs = prev ? Date.parse(prev.created_at) : NaN;
      const shouldShowDivider =
        !prev ||
        (Number.isFinite(currMs) &&
          Number.isFinite(prevMs) &&
          currMs - prevMs >= FIVE_MINUTES_MS);
      if (shouldShowDivider && Number.isFinite(currMs)) {
        items.push({
          kind: 'time_divider',
          key: `time-${msg.id}`,
          label: formatDividerTimestamp(msg.created_at),
        });
      }
    }
    return items;
  }, [messages, pendingMessages]);

  useEffect(() => {
    pruneMeasuredItems(new Set(chatListItems.map((item) => item.key)));
  }, [chatListItems, pruneMeasuredItems]);

  return (
    <Screen scroll={false} padded={false} bottomInset={false} silkBackdrop>
      {voicePlaybackReady ? (
        <VoicePlaybackBridge onChange={handleVoicePlaybackChange} />
      ) : null}
      <View style={styles.flex}>
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.chatDimVeil]} />
        <View style={styles.topChrome}>
          <View style={styles.header}>
            {/* P5：返回按钮收敛为共享 BackButton（38×38 L1 静谧玻璃）。 */}
            <BackButton onPress={() => router.back()} />
            <View style={styles.partnerIdentity}>
              <View style={styles.partnerAvatar}>
                <UserAvatar
                  avatarKey={partnerAvatarKey}
                  avatarUrl={partnerAvatarUrl}
                  size={42}
                />
                <View style={styles.onlineDot} />
              </View>
              <View>
                <Text style={styles.partnerName}>{partnerName}</Text>
                <Text style={styles.partnerMeta}>你的伴侣</Text>
              </View>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="打开麦麦"
              hitSlop={8}
              onPress={() => {
                setMaMaiAnchorMessage(null);
                setHasUnreadStateCard(false);
                setMaMaiSheetVisible(true);
              }}
              style={({ pressed }) => [
                styles.headerButton,
                pressed && styles.pressed,
              ]}
            >
              <MaMaiAvatar size={32} />
              {hasUnreadStateCard ? <View style={styles.mamaiUnreadDot} /> : null}
            </Pressable>
          </View>

          <ConversationStatusStrip
            hasStatusTransport={Boolean(statusTransport)}
            remoteStatuses={remoteStatuses}
            partnerName={partnerName}
            prototypeExpiresAt={partnerStatus.expiresAt}
            now={now}
            statusRefreshMs={statusRefreshMs}
            onOpenSheet={handleStatus}
          />
          {isReconnecting ? (
            <View accessibilityRole="alert" style={styles.reconnectNotice}>
              <Ionicons name="cloud-offline-outline" size={14} color={themeColors.inkSoft} />
              <Text style={styles.reconnectText}>连接中断，正在恢复消息…</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.chatStage}>
          <Reanimated.View style={[styles.listStage, listShiftStyle]}>
              <GestureDetector gesture={listSimultaneousGesture}>
                <FlatList
                  testID="conversation-scroll-view"
                  ref={(node) => {
                    messageListRef.current = node as unknown as {
                      scrollToOffset?: (options: {
                        offset: number;
                        animated?: boolean;
                      }) => void;
                      scrollToEnd: (options?: { animated?: boolean }) => void;
                      scrollTo?: (options: { y?: number; animated?: boolean }) => void;
                    } | null;
                  }}
                  style={styles.flex}
                  data={chatListItems}
                  inverted={isInvertedList}
                  keyExtractor={(item) => item.key}
                  initialNumToRender={6}
                  maxToRenderPerBatch={4}
                  windowSize={5}
                  removeClippedSubviews={Platform.OS === 'android'}
                  onLayout={onListLayout}
                  onContentSizeChange={onListContentSizeChange}
                  keyboardShouldPersistTaps="handled"
                  keyboardDismissMode="none"
                  showsVerticalScrollIndicator={false}
                  contentContainerStyle={[
                    styles.messages,
                    isInvertedList && styles.invertedMessages,
                  ]}
                  onScroll={handleListScroll}
                  onScrollBeginDrag={() => {
                    if (hasOpenInput && !isAtBottomRef.current) {
                      dismissComposerAndKeyboard();
                    }
                  }}
                  onTouchStart={handleListTouchStart}
                  onTouchMove={handleListTouchMove}
                  onTouchEnd={handleListTouchEnd}
                  scrollEventThrottle={16}
                  ListFooterComponent={
                    isInvertedList ? (
                      <>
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
                                <ActivityIndicator
                                  size="small"
                                  color={themeColors.lavenderDark}
                                />
                              ) : (
                                <Text style={styles.loadOlderText}>加载更早消息</Text>
                              )}
                            </Pressable>
                          </>
                        ) : null}
                      </>
                    ) : undefined
                  }
                  ListEmptyComponent={
                    !isInvertedList ? (
                      <>
                        <Text style={styles.dayLabel}>今天</Text>
                        {loadState === 'loading' ? (
                          <View
                            accessibilityLabel="正在加载对话"
                            style={styles.loadingState}
                          >
                            <ActivityIndicator color={themeColors.lavender} />
                            <Text style={styles.loadingText}>
                              正在加载你们的对话…
                            </Text>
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
                        {loadState === 'ready' ? (
                          <View
                            accessibilityLabel="初见破冰提示"
                            style={styles.emptyState}
                          >
                            <Ionicons
                              name="sparkles-outline"
                              size={24}
                              color={themeColors.amberAccentText}
                            />
                            <Text style={styles.emptyTitle}>你们已连接彼此</Text>
                            <Text style={styles.emptyBody}>
                              发一句你好，或者在上方设置你此刻的沟通状态吧
                            </Text>
                          </View>
                        ) : null}
                      </>
                    ) : undefined
                  }
                  renderItem={({ item }) => {
                    if (item.kind === 'time_divider') {
                      return (
                        <View
                          onLayout={(e) =>
                            reportItemHeight(item.key, e.nativeEvent.layout.height)
                          }
                          style={styles.timeDividerRow}
                        >
                          <Text style={styles.timeDividerText}>{item.label}</Text>
                        </View>
                      );
                    }
                    if (item.kind === 'pending') {
                      const pending = item.pending;
                      return (
                        <View
                          onLayout={(e) =>
                            reportItemHeight(item.key, e.nativeEvent.layout.height)
                          }
                          style={[styles.messageRow, styles.messageRowMine]}
                        >
                          <View style={[styles.messageColumn, styles.messageColumnMine]}>
                            <View
                              style={[
                                styles.bubble,
                                pending.localMedia ? styles.mediaBubble : styles.myBubble,
                              ]}
                            >
                              {pending.replyPreview ? (
                                <View style={[styles.replyQuote, styles.myReplyQuote]}>
                                  <Text
                                    numberOfLines={2}
                                    style={[
                                      styles.replyQuoteText,
                                      styles.myReplyQuoteText,
                                    ]}
                                  >
                                    {pending.replyPreview}
                                  </Text>
                                </View>
                              ) : null}
                              {pending.localMedia?.kind === 'image' ? (
                                <Image
                                  accessibilityLabel="正在发送的照片"
                                  source={{ uri: pending.localMedia.uri }}
                                  resizeMode="cover"
                                  style={styles.messageImage}
                                />
                              ) : pending.localMedia?.kind === 'video' ? (
                                <VideoThumbnailBubble
                                  url={pending.localMedia.uri}
                                  durationMs={pending.localMedia.duration_ms ?? 0}
                                />
                              ) : (
                                <Text style={[styles.messageText, styles.myMessageText]}>
                                  {pending.content}
                                </Text>
                              )}
                            </View>
                            {pending.state === 'failed' ? (
                              <View style={styles.failedActions}>
                                <Pressable
                                  accessibilityRole="button"
                                  accessibilityLabel={
                                    pending.localMedia ? '重试媒体发送' : '重试发送'
                                  }
                                  onPress={() =>
                                    pending.localMedia
                                      ? void submitPendingMedia(pending)
                                      : void submitPendingMessage(pending)
                                  }
                                  style={styles.failedDelivery}
                                >
                                  <Ionicons
                                    name="alert-circle-outline"
                                    size={13}
                                    color={themeColors.danger}
                                  />
                                  <Text style={styles.failedDeliveryText}>
                                    未发送，点此重试
                                  </Text>
                                </Pressable>
                                {pending.localMedia ? (
                                  <Pressable
                                    accessibilityRole="button"
                                    accessibilityLabel="移除失败媒体"
                                    onPress={() =>
                                      setPendingMessages((current) =>
                                        current.filter(
                                          (entry) => entry.localId !== pending.localId,
                                        ),
                                      )
                                    }
                                    style={styles.removeFailedMedia}
                                  >
                                    <Ionicons
                                      name="close"
                                      size={14}
                                      color={themeColors.inkSoft}
                                    />
                                  </Pressable>
                                ) : null}
                              </View>
                            ) : pending.localMedia ||
                              pendingTickNow - pending.createdAtMs >= 350 ? (
                              <Text style={styles.deliveryText}>
                                {pending.localMedia ? '上传中…' : '发送中…'}
                              </Text>
                            ) : null}
                          </View>
                          <View style={styles.smallAvatar}>
                            <UserAvatar
                              avatarKey={currentUserAvatarKey}
                              avatarUrl={currentUserAvatarUrl}
                              size={36}
                            />
                          </View>
                        </View>
                      );
                    }
                    const message = item.message;
                    const mine = message.sender_id === currentUserId;
                    const capsuleDurationSec =
                      Number(message.metadata?.duration_ms ?? 0) > 0
                        ? Math.max(
                            1,
                            Math.round(Number(message.metadata?.duration_ms ?? 0) / 1000),
                          )
                        : null;
                    return (
                      <View
                        onLayout={(e) =>
                          reportItemHeight(item.key, e.nativeEvent.layout.height)
                        }
                      >
                      <SwipeableMessageRow
                        disabled={Boolean(message.recalled_at)}
                        onQuote={() => startQuoteReply(message)}
                      >
                <View style={[styles.messageRow, mine && styles.messageRowMine]}>
                {!mine ? (
                  <View style={styles.smallAvatar}>
                    <UserAvatar
                      avatarKey={partnerAvatarKey}
                      avatarUrl={partnerAvatarUrl}
                      size={36}
                    />
                  </View>
                ) : null}
                <View style={[styles.messageColumn, mine && styles.messageColumnMine]}>
                  <View
                    collapsable={false}
                    ref={(node) => {
                      bubbleRefs.current[message.id] = node as unknown as {
                        measureInWindow?: (
                          callback: (
                            x: number,
                            y: number,
                            width: number,
                            height: number,
                          ) => void,
                        ) => void;
                      } | null;
                    }}
                  >
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={
                        message.message_type === 'capsule' && !message.recalled_at
                          ? '封存的情感胶囊，轻点开启'
                          : mine
                            ? `我发送的消息：${message.content || message.message_type}`
                            : `收到的消息：${message.content || message.message_type}`
                      }
                      onPress={() => {
                        if (message.message_type === 'capsule' && !message.recalled_at) {
                          openCapsuleModal(message);
                          return;
                        }
                        const url = message.metadata?.url;
                        if (typeof url !== 'string') return;
                        if (message.message_type === 'file') {
                          void Linking.openURL(url);
                        } else if (
                          message.message_type === 'image' ||
                          message.message_type === 'video'
                        ) {
                          setMediaViewer({
                            kind: message.message_type,
                            url,
                          });
                        }
                      }}
                      onLongPress={() => openMessagePopover(message)}
                      delayLongPress={260}
                    style={({ pressed }) => [
                      styles.bubble,
                      mine ? styles.myBubble : styles.partnerBubble,
                      (message.message_type === 'image' ||
                        message.message_type === 'video') &&
                        !message.recalled_at &&
                        styles.mediaBubble,
                      message.message_type === 'sticker' && styles.stickerBubble,
                      message.message_type === 'capsule' && styles.capsuleBubble,
                      message.message_type === 'voice' && styles.voiceContainer,
                      pressed && styles.pressed,
                    ]}
                  >
                    {message.reply_to ? (
                      <View style={[styles.replyQuote, mine && styles.myReplyQuote]}>
                        <Text
                          numberOfLines={2}
                          style={[styles.replyQuoteText, mine && styles.myReplyQuoteText]}
                        >
                          {message.reply_to.recalled_at
                            ? '引用了一条已撤回的消息'
                            : message.reply_to.message_type === 'voice'
                              ? '[语音消息]'
                              : message.reply_to.content || '引用了一条附件消息'}
                        </Text>
                      </View>
                    ) : null}
                    {message.recalled_at ? (
                      <Text style={styles.recalledText}>消息已撤回</Text>
                    ) : message.message_type === 'image' ? (
                      typeof message.metadata?.url === 'string' ? (
                        <Image
                          source={{ uri: message.metadata.url }}
                          fadeDuration={120}
                          style={styles.messageImage}
                          resizeMode="cover"
                        />
                      ) : (
                        <View style={styles.attachmentFallback}>
                          <Ionicons name="image-outline" size={26} color={themeColors.lavenderDark} />
                          <Text style={styles.attachmentFallbackText}>图片</Text>
                        </View>
                      )
                    ) : message.message_type === 'video' ? (
                      <VideoThumbnailBubble
                        url={
                          typeof message.metadata?.url === 'string'
                            ? message.metadata.url
                            : null
                        }
                        durationMs={Number(message.metadata?.duration_ms ?? 0)}
                      />
                    ) : message.message_type === 'file' ? (
                      <View style={styles.attachmentCard}>
                        <Ionicons name="document-text" size={30} color={themeColors.lavenderDark} />
                        <View style={styles.attachmentCopy}>
                          <Text style={styles.attachmentTitle}>
                            {String(message.metadata?.file_name ?? '文件')}
                          </Text>
                          <Text style={styles.attachmentMeta}>文件消息</Text>
                        </View>
                      </View>
                    ) : message.message_type === 'voice' ? (
                      <VoiceMessageBubble
                        durationMs={Number(message.metadata?.duration_ms ?? 0)}
                        mine={mine}
                        playing={effectivePlayingVoiceId === message.id}
                        progress={
                          effectivePlayingVoiceId === message.id
                            ? voicePlayerStatus.currentTime /
                              Math.max(
                                1,
                                voicePlayerStatus.duration ||
                                  Number(message.metadata?.duration_ms ?? 0) / 1000,
                              )
                            : 0
                        }
                        onPress={() => toggleVoicePlayback(message)}
                        onLongPress={() => openMessagePopover(message)}
                        delayLongPress={260}
                      />
                    ) : message.message_type === 'sticker' ? (
                      <Text style={styles.stickerText}>{message.content}</Text>
                    ) : message.message_type === 'capsule' ? (
                      <View style={styles.capsuleMessage}>
                        <View style={styles.capsuleMessageHeader}>
                          <View style={styles.capsuleSealBadge}>
                            <Ionicons name="lock-closed" size={13} color={themeColors.amberAccentText} />
                            <Text style={styles.capsuleMessageLabel}>情感胶囊</Text>
                          </View>
                          <Pressable
                            accessibilityLabel={
                              message.favorite ? '取消收藏胶囊' : '收藏胶囊'
                            }
                            onPress={() => void toggleMessageFavorite(message)}
                            style={styles.capsuleFavorite}
                          >
                            <Ionicons
                              name={message.favorite ? 'star' : 'star-outline'}
                              size={17}
                              color={message.favorite ? themeColors.amberAccentText : themeColors.inkSoft}
                            />
                          </Pressable>
                        </View>
                        <Text style={styles.capsuleMysteryTitle}>一枚封存的情感胶囊</Text>
                        <Text style={styles.capsuleMysteryHint}>
                          {capsuleDurationSec
                            ? `${capsuleDurationSec}″ 真实语音 · 轻点开启`
                            : '封缄心意 · 轻点开启'}
                        </Text>
                      </View>
                    ) : message.metadata?.bilateral_kind === 'invite' ? (
                      <View
                        accessibilityLabel="双边沟通邀请卡"
                        style={styles.bilateralInviteCard}
                      >
                        <View style={styles.bilateralInviteHead}>
                          <Ionicons
                            name="git-compare-outline"
                            size={15}
                            color={themeColors.amberAccentText}
                          />
                          <Text style={styles.bilateralInviteTitle}>
                            麦麦双边温和沟通邀请
                          </Text>
                        </View>
                        <Text style={[styles.messageText, mine && styles.myMessageText]}>
                          {message.content}
                        </Text>
                        {!mine ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="同意并进入双边沟通"
                            onPress={() => handleAcceptBilateral(message)}
                            style={({ pressed }) => [
                              styles.bilateralActionBtn,
                              pressed && styles.pressed,
                            ]}
                          >
                            <Text style={styles.bilateralActionText}>
                              同意并进入双边沟通
                            </Text>
                          </Pressable>
                        ) : (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="进入双边沟通界面"
                            onPress={() => setBilateralVisible(true)}
                            style={({ pressed }) => [
                              styles.bilateralActionBtn,
                              pressed && styles.pressed,
                            ]}
                          >
                            <Text style={styles.bilateralActionText}>
                              进入双边沟通界面
                            </Text>
                          </Pressable>
                        )}
                      </View>
                    ) : (
                      <View>
                        <Text style={[styles.messageText, mine && styles.myMessageText]}>
                          {message.content}
                        </Text>
                      </View>
                    )}
                    </Pressable>
                  </View>
                  {message.message_type === 'voice' && voiceTranscripts[message.id] ? (
                    <View
                      accessibilityLabel="语音转文字结果"
                      style={[
                        styles.voiceTranscriptCard,
                        mine && styles.voiceTranscriptCardMine,
                      ]}
                    >
                      {voiceTranscripts[message.id].status === 'loading' ? (
                        <View style={styles.voiceTranscriptLoading}>
                          <ActivityIndicator size="small" color={themeColors.amberAccentText} />
                          <Text style={styles.voiceTranscriptHint}>正在转成文字…</Text>
                        </View>
                      ) : voiceTranscripts[message.id].status === 'error' ? (
                        <View style={styles.voiceTranscriptErrorRow}>
                          <Text style={styles.voiceTranscriptErrorText}>
                            {voiceTranscripts[message.id].text}
                          </Text>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="收起语音文字"
                            onPress={() =>
                              setVoiceTranscripts((current) => {
                                const next = { ...current };
                                delete next[message.id];
                                return next;
                              })
                            }
                          >
                            <Text style={styles.voiceTranscriptMutedAction}>收起</Text>
                          </Pressable>
                        </View>
                      ) : (
                        <>
                          <Text style={styles.voiceTranscriptBody}>
                            {voiceTranscripts[message.id].text}
                          </Text>
                          <View style={styles.voiceTranscriptActions}>
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel="复制语音文字"
                              onPress={() =>
                                handleCopyText(voiceTranscripts[message.id]?.text ?? '')
                              }
                            >
                              <Text style={styles.voiceTranscriptActionText}>复制</Text>
                            </Pressable>
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel="收起语音文字"
                              onPress={() =>
                                setVoiceTranscripts((current) => {
                                  const next = { ...current };
                                  delete next[message.id];
                                  return next;
                                })
                              }
                            >
                              <Text style={styles.voiceTranscriptMutedAction}>收起</Text>
                            </Pressable>
                          </View>
                        </>
                      )}
                    </View>
                  ) : null}
                </View>
                {mine ? (
                  <View style={styles.smallAvatar}>
                    <UserAvatar
                      avatarKey={currentUserAvatarKey}
                      avatarUrl={currentUserAvatarUrl}
                      size={36}
                    />
                  </View>
                ) : null}
                </View>
              </SwipeableMessageRow>
                      </View>
                    );
                  }}
                />
              </GestureDetector>
          {!isAtBottom ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                unreadBelowCount > 0 ? `${unreadBelowCount}条未读消息` : '回到底部'
              }
              onPress={scrollToBottom}
              style={({ pressed }) => [
                unreadBelowCount > 0
                  ? styles.scrollUnreadPill
                  : styles.scrollBottomButton,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons
                name="arrow-down"
                size={unreadBelowCount > 0 ? 15 : 19}
                color={unreadBelowCount > 0 ? themeColors.amberOn : themeColors.amberAccentText}
              />
              {unreadBelowCount > 0 ? (
                <Text style={styles.scrollUnreadText}>
                  {unreadBelowCount}条未读消息
                </Text>
              ) : null}
            </Pressable>
          ) : null}
        </Reanimated.View>

        <ComposerPanelTray
          floating
          composerState={trayState.state}
          emojiMounted={trayState.emojiMounted}
          panelHeight={keyboardMetrics.panelHeight}
          panelOffset={panelOffset}
          onSelectEmoji={(emoji) => insertEmojiRef.current(emoji)}
          onClosePanel={() => closePanelRef.current()}
          onAlbum={handleAlbum}
          onCamera={handleCamera}
          onFile={handleFile}
          onStatus={handleStatus}
          onBilateral={handleInitiateBilateral}
        />

        <Reanimated.View style={[styles.composerLayer, composerShiftStyle]}>
        {copyToast ? (
          <View style={styles.copyToastPill}>
            <Ionicons name="checkmark-circle" size={14} color={themeColors.amberAccentText} />
            <Text style={styles.copyToastText}>已复制</Text>
          </View>
        ) : null}
        {editingMessage ? (
          <View style={styles.editComposerPreview}>
            <View style={styles.replyComposerLine} />
            <View style={styles.replyComposerCopy}>
              <Text style={styles.replyComposerLabel}>正在编辑消息</Text>
              <Text numberOfLines={1} style={styles.replyComposerText}>
                {editingMessage.content}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="取消编辑"
              onPress={() => {
                setEditingMessage(null);
                setComposerDraft('');
                setMessageActionError(null);
              }}
              style={styles.replyComposerClose}
            >
              <Ionicons name="close" size={18} color={themeColors.inkSoft} />
            </Pressable>
          </View>
        ) : null}
        {replyingTo ? (
          <View style={styles.replyComposerPreview}>
            <View style={styles.replyComposerLine} />
            <View style={styles.replyComposerCopy}>
              <Text style={styles.replyComposerLabel}>正在引用</Text>
              <Text numberOfLines={1} style={styles.replyComposerText}>
                {replyingTo.recalled_at
                  ? '消息已撤回'
                  : replyingTo.message_type === 'voice'
                    ? Number(replyingTo.metadata?.duration_ms ?? 0) > 0
                      ? `语音 ${Math.max(1, Math.round(Number(replyingTo.metadata?.duration_ms ?? 0) / 1000))}″`
                      : '语音消息'
                    : replyingTo.content || '一条附件消息'}
              </Text>
            </View>
            <Pressable
              accessibilityLabel="取消引用"
              onPress={() => setReplyingTo(null)}
              style={styles.replyComposerClose}
            >
              <Ionicons name="close" size={18} color={themeColors.inkSoft} />
            </Pressable>
          </View>
        ) : null}
        <View
          style={[
            styles.composerDock,
            {
              paddingBottom: composerBottomPadding(insets.bottom),
            },
          ]}
        >
          {attachmentError ? (
            <Text accessibilityRole="alert" style={styles.composerError}>
              {attachmentError}
            </Text>
          ) : null}
          {messageActionError ? (
            <Text accessibilityRole="alert" style={styles.composerError}>
              {messageActionError}
            </Text>
          ) : null}
          <MessageComposer
            value={composerDraft}
            onChangeText={setComposerDraft}
            onSend={handleSendDraft}
            onVoiceStart={handleVoiceStart}
            onVoiceRelease={handleVoiceRelease}
            onVoiceCancel={handleVoiceCancel}
            onVoiceTranscribe={handleVoiceTranscribe}
            onAlbum={handleAlbum}
            onCamera={handleCamera}
            onFile={handleFile}
            onStatus={handleStatus}
            onBilateral={handleInitiateBilateral}
            recording={recordingVoice}
            recordingDurationMs={recordingDurationMs}
            recordingMetering={recordingMetering}
            uploading={uploadingAttachment}
            panelHeight={keyboardMetrics.panelHeight}
            externalImeHeight={imeHeight}
            externalImeProgress={imeProgress}
            focusSignal={composerFocusSignal}
            dismissSignal={composerDismissSignal}
            hideInlinePanel
            externalPanelOffset={panelOffset}
            onTrayStateChange={setTrayState}
            onEmojiInsertReady={handleEmojiInsertReady}
            onClosePanelReady={handleClosePanelReady}
          />
        </View>
          </Reanimated.View>
        </View>
      </View>

      {cameraVisible ? (
        <CameraCaptureModal
          visible={cameraVisible}
          onClose={() => setCameraVisible(false)}
          onCaptured={sendCameraMedia}
        />
      ) : null}
      {permissionScope !== null ? (
        <PermissionDialog
          scope={permissionScope}
          onClose={() => setPermissionScope(null)}
        />
      ) : null}
      {mediaViewer !== null ? (
        <MediaViewerModal
          visible={mediaViewer !== null}
          kind={mediaViewer?.kind ?? null}
          url={mediaViewer?.url ?? null}
          onClose={() => setMediaViewer(null)}
        />
      ) : null}

      {statusSheet ? (
      <BottomSheet visible={statusSheet} onClose={() => setStatusSheet(false)} title="现在的沟通状态">
        <Text style={styles.sheetDescription}>状态会显示具体结束时间，不产生催促提醒</Text>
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
                  color={themeColors.lavenderDark}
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
              <Ionicons name={option.icon} size={19} color={themeColors.lavenderDark} />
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
              只显示明确时间{'\n'}最多可选择未来 24 小时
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
      ) : null}

      {Boolean(messageSheet) && pendingMessageDeletion === null ? (
      <Modal
        visible={Boolean(messageSheet) && pendingMessageDeletion === null}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setMessageSheet(null);
          setMessageActionError(null);
        }}
      >
        {messageSheet ? (() => {
          const isMine = messageSheet.sender_id === currentUserId;
          const isRecalled = Boolean(messageSheet.recalled_at);
          const isVoice = messageSheet.message_type === 'voice';
          const vpWidth = screenWidth || 390;
          const vpHeight = screenHeight || 844;
          const popoverWidth = isRecalled ? 92 : isMine ? 236 : 292;
          const popoverHeight = isRecalled ? 72 : 136;
          const centerX = popoverAnchor
            ? popoverAnchor.x + popoverAnchor.width / 2
            : vpWidth / 2;
          const left = popoverAnchor
            ? Math.max(
                12,
                Math.min(centerX - popoverWidth / 2, vpWidth - popoverWidth - 12),
              )
            : Math.round((vpWidth - popoverWidth) / 2);
          const showAbove = popoverAnchor
            ? popoverAnchor.y - popoverHeight - 14 >= insets.top + 8
            : true;
          const top = popoverAnchor
            ? showAbove
              ? popoverAnchor.y - popoverHeight - 10
              : Math.min(
                  popoverAnchor.y + popoverAnchor.height + 10,
                  vpHeight - popoverHeight - insets.bottom - 16,
                )
            : Math.round(vpHeight * 0.34);
          const arrowLeft = Math.max(
            16,
            Math.min(centerX - left - 6, popoverWidth - 28),
          );

          return (
            <View style={styles.popoverBackdrop}>
              <Pressable
                accessibilityLabel="关闭消息操作浮层"
                onPress={() => {
                  setMessageSheet(null);
                  setMessageActionError(null);
                }}
                style={StyleSheet.absoluteFill}
              />
              <View
                accessibilityLabel="消息操作浮层"
                style={[styles.popoverCard, { left, top, width: popoverWidth }]}
              >
                {!showAbove ? (
                  <View
                    style={[
                      styles.popoverArrow,
                      styles.popoverArrowTop,
                      { left: arrowLeft },
                    ]}
                  />
                ) : null}
                {isRecalled ? (
                  <View style={styles.popoverRow}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setPendingMessageDeletion('me')}
                      style={styles.popoverItem}
                    >
                      <Ionicons name="trash-outline" size={20} color={themeColors.danger} />
                      <Text style={[styles.popoverLabel, styles.dangerText]}>删除</Text>
                    </Pressable>
                  </View>
                ) : isMine ? (
                  <>
                    <View style={styles.popoverRow}>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => startQuoteReply(messageSheet)}
                        style={styles.popoverItem}
                      >
                        <Ionicons name="return-up-back-outline" size={20} color={themeColors.ink} />
                        <Text style={styles.popoverLabel}>引用</Text>
                      </Pressable>
                      {isVoice ? (
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => void handleTranscribeVoiceMessage(messageSheet)}
                          style={styles.popoverItem}
                        >
                          <Ionicons
                            name="document-text-outline"
                            size={19}
                            color={themeColors.ink}
                          />
                          <Text style={styles.popoverLabel}>转文字</Text>
                        </Pressable>
                      ) : (
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => handleCopyMessage(messageSheet)}
                          style={styles.popoverItem}
                        >
                          <Ionicons name="copy-outline" size={19} color={themeColors.ink} />
                          <Text style={styles.popoverLabel}>复制</Text>
                        </Pressable>
                      )}
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => void toggleMessageFavorite(messageSheet)}
                        style={styles.popoverItem}
                      >
                        <Ionicons
                          name={messageSheet.favorite ? 'star' : 'star-outline'}
                          size={20}
                          color={messageSheet.favorite ? themeColors.amberAccentText : themeColors.ink}
                        />
                        <Text style={styles.popoverLabel}>
                          {messageSheet.favorite ? '取消收藏' : '收藏'}
                        </Text>
                      </Pressable>
                    </View>
                    <View style={styles.popoverDivider} />
                    <View style={styles.popoverRow}>
                      {messageSheet.message_type === 'text' ? (
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => startInlineEdit(messageSheet)}
                          style={styles.popoverItem}
                        >
                          <Ionicons name="create-outline" size={20} color={themeColors.ink} />
                          <Text style={styles.popoverLabel}>编辑</Text>
                        </Pressable>
                      ) : null}
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => setPendingMessageDeletion('everyone')}
                        style={styles.popoverItem}
                      >
                        <Ionicons name="arrow-undo-outline" size={20} color={themeColors.danger} />
                        <Text style={[styles.popoverLabel, styles.dangerText]}>撤回</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => setPendingMessageDeletion('me')}
                        style={styles.popoverItem}
                      >
                        <Ionicons name="trash-outline" size={20} color={themeColors.danger} />
                        <Text style={[styles.popoverLabel, styles.dangerText]}>删除</Text>
                      </Pressable>
                    </View>
                  </>
                ) : (
                  <>
                    <View style={styles.popoverRow}>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => startQuoteReply(messageSheet)}
                        style={styles.popoverItem}
                      >
                        <Ionicons name="return-up-back-outline" size={20} color={themeColors.ink} />
                        <Text style={styles.popoverLabel}>引用</Text>
                      </Pressable>
                      {isVoice ? (
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => void handleTranscribeVoiceMessage(messageSheet)}
                          style={styles.popoverItem}
                        >
                          <Ionicons
                            name="document-text-outline"
                            size={19}
                            color={themeColors.ink}
                          />
                          <Text style={styles.popoverLabel}>转文字</Text>
                        </Pressable>
                      ) : (
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => handleCopyMessage(messageSheet)}
                          style={styles.popoverItem}
                        >
                          <Ionicons name="copy-outline" size={19} color={themeColors.ink} />
                          <Text style={styles.popoverLabel}>复制</Text>
                        </Pressable>
                      )}
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => void toggleMessageFavorite(messageSheet)}
                        style={styles.popoverItem}
                      >
                        <Ionicons
                          name={messageSheet.favorite ? 'star' : 'star-outline'}
                          size={20}
                          color={messageSheet.favorite ? themeColors.amberAccentText : themeColors.ink}
                        />
                        <Text style={styles.popoverLabel}>
                          {messageSheet.favorite ? '取消收藏' : '收藏'}
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => setPendingMessageDeletion('me')}
                        style={styles.popoverItem}
                      >
                        <Ionicons name="trash-outline" size={20} color={themeColors.danger} />
                        <Text style={[styles.popoverLabel, styles.dangerText]}>删除</Text>
                      </Pressable>
                    </View>
                    <View style={styles.popoverDivider} />
                    <View style={styles.popoverRow}>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                          const target = messageSheet;
                          setMaMaiAnchorMessage(target);
                          setMessageSheet(null);
                          setMaMaiSheetVisible(true);
                        }}
                        style={styles.popoverItemWide}
                      >
                        <Ionicons
                          name="chatbubble-ellipses-outline"
                          size={19}
                          color={themeColors.amberAccentText}
                        />
                        <Text style={styles.popoverLabelWide}>跟麦麦聊这句</Text>
                      </Pressable>
                    </View>
                  </>
                )}
                {messageActionError ? (
                  <Text accessibilityRole="alert" style={styles.actionError}>
                    {messageActionError}
                  </Text>
                ) : null}
                {showAbove ? (
                  <View
                    style={[
                      styles.popoverArrow,
                      styles.popoverArrowBottom,
                      { left: arrowLeft },
                    ]}
                  />
                ) : null}
              </View>
            </View>
          );
        })() : null}
      </Modal>
      ) : null}

      {pendingMessageDeletion !== null ? (
      <ConfirmDialog
        visible={pendingMessageDeletion !== null}
        title={
          pendingMessageDeletion === 'everyone'
            ? '确认撤回这条消息？'
            : '确认从你的聊天中删除？'
        }
        body={
          pendingMessageDeletion === 'everyone'
            ? '双方聊天中都会显示“消息已撤回”。已保存到共同回忆的内容仍会保留。'
            : '这条消息只会从你的聊天列表隐藏，对方的聊天不会被修改。'
        }
        confirmLabel={
          pendingMessageDeletion === 'everyone' ? '确认撤回' : '确认删除'
        }
        onCancel={() => setPendingMessageDeletion(null)}
        onConfirm={() => {
          const scope = pendingMessageDeletion;
          setPendingMessageDeletion(null);
          if (scope) void deleteSelectedMessage(scope);
        }}
      />
      ) : null}

      {mamaiSheetVisible ? (
        <MaMaiSheet
          visible={mamaiSheetVisible}
          onClose={() => setMaMaiSheetVisible(false)}
          selectedMessage={mamaiAnchorMessage}
          onClearSelectedMessage={() => setMaMaiAnchorMessage(null)}
          partnerName={partnerName}
          mamaiTransport={mamaiTransport}
          voiceRecorder={voiceRecorder}
          speechToTextTransport={speechToTextTransport}
          onPutInComposer={(text) => {
            const trimmed = text.trim();
            if (!trimmed) return;
            setComposerDraft(trimmed);
            setMaMaiSheetVisible(false);
          }}
        />
      ) : null}

      {bilateralVisible ? (
        <BilateralCommunicationModal
          visible={bilateralVisible}
          mode={bilateralMode}
          onClose={() => setBilateralVisible(false)}
          currentUserId={currentUserId}
          currentUserAvatarKey={currentUserAvatarKey}
          currentUserAvatarUrl={currentUserAvatarUrl}
          partnerName={partnerName}
          partnerAvatarKey={partnerAvatarKey}
          partnerAvatarUrl={partnerAvatarUrl}
          messages={messages}
          translateBilateral={mamaiTransport?.translateBilateralMessage}
          voiceRecorder={voiceRecorder}
          speechToTextTransport={speechToTextTransport}
          onSendMessage={handleSendBilateralMessage}
          onSendVoiceMessage={handleSendBilateralVoice}
        />
      ) : null}

      {bilateralChoiceVisible ? (
      <BottomSheet
        visible={bilateralChoiceVisible}
        onClose={() => setBilateralChoiceVisible(false)}
        title="双边温和沟通"
      >
        <Text style={styles.sheetDescription}>
          选择自己先借助麦麦温和整理表达，或邀请 {partnerName} 一起进入
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="自己先用双边沟通"
          onPress={handleEnterBilateralSolo}
          style={({ pressed }) => [styles.optionRow, pressed && styles.pressed]}
        >
          <View style={styles.optionCopy}>
            <Text style={styles.optionTitle}>自己先用</Text>
            <Text style={styles.optionBody}>
              不发邀请卡片，写下或说出想讲的话，由麦麦帮你润色后再决定怎么发出
            </Text>
          </View>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="邀请伴侣进入双边沟通"
          onPress={handleInviteBilateralPartner}
          style={({ pressed }) => [styles.optionRow, pressed && styles.pressed]}
        >
          <View style={styles.optionCopy}>
            <Text style={styles.optionTitle}>邀请 {partnerName} 一起进入</Text>
            <Text style={styles.optionBody}>
              发送一张柔和邀请卡，双方同意后在安静空间里慢慢对齐想法
            </Text>
          </View>
        </Pressable>
      </BottomSheet>
      ) : null}

      {unsealingCapsule !== null ? (
      <Modal
        visible={unsealingCapsule !== null}
        transparent
        animationType="fade"
        onRequestClose={closeCapsuleModal}
      >
        <View style={styles.unsealBackdrop}>
          <Pressable
            accessibilityLabel="关闭情感胶囊遮罩"
            onPress={closeCapsuleModal}
            style={StyleSheet.absoluteFill}
          />
          {unsealingCapsule ? (
            <Animated.View
              accessibilityLabel="情感胶囊拆封弹窗"
              style={[styles.unsealCard, { transform: [{ scale: unsealScale }] }]}
            >
              <View style={styles.unsealTopRow}>
                <View style={styles.unsealBadge}>
                  <Ionicons name="sparkles" size={13} color={themeColors.amberAccentText} />
                  <Text style={styles.unsealBadgeText}>情感胶囊已开启</Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    unsealingCapsule.favorite ? '取消收藏弹窗胶囊' : '收藏弹窗胶囊'
                  }
                  onPress={() => void toggleMessageFavorite(unsealingCapsule)}
                  style={styles.unsealFavBtn}
                >
                  <Ionicons
                    name={unsealingCapsule.favorite ? 'star' : 'star-outline'}
                    size={18}
                    color={unsealingCapsule.favorite ? themeColors.amberAccentText : themeColors.inkSoft}
                  />
                </Pressable>
              </View>

              <CapsuleArtifact
                compact
                sealed={false}
                opened
                durationLabel={
                  Number(unsealingCapsule.metadata?.duration_ms ?? 0) > 0
                    ? `${Math.max(1, Math.round(Number(unsealingCapsule.metadata?.duration_ms ?? 0) / 1000))}″ 真实语音`
                    : undefined
                }
              />

              {typeof unsealingCapsule.metadata?.url === 'string' ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    effectivePlayingVoiceId === unsealingCapsule.id &&
                    voicePlayerStatus.playing
                      ? '暂停胶囊原声'
                      : '播放胶囊原声'
                  }
                  onPress={() => toggleVoicePlayback(unsealingCapsule)}
                  style={({ pressed }) => [styles.unsealVoiceBar, pressed && styles.pressed]}
                >
                  <View style={styles.unsealVoiceCircle}>
                    <Ionicons
                      name={
                        effectivePlayingVoiceId === unsealingCapsule.id &&
                        voicePlayerStatus.playing
                          ? 'pause'
                          : 'play'
                      }
                      size={16}
                      color={themeColors.amberOn}
                    />
                  </View>
                  <View style={styles.unsealVoiceCopy}>
                    <Text style={styles.unsealVoiceTitle}>
                      {effectivePlayingVoiceId === unsealingCapsule.id &&
                      voicePlayerStatus.playing
                        ? '正在播放伴侣原声'
                        : '点击收听封存的原声'}
                    </Text>
                    <Text style={styles.unsealVoiceSub}>
                      {Math.max(
                        1,
                        Math.round(Number(unsealingCapsule.metadata?.duration_ms ?? 1000) / 1000),
                      )}
                      ″ 录音 · {formatMessageTime(unsealingCapsule.created_at)}
                    </Text>
                  </View>
                </Pressable>
              ) : null}

              <ScrollView
                showsVerticalScrollIndicator={false}
                style={styles.unsealBodyScroll}
              >
                <Text accessibilityLabel="已拆封胶囊正文" style={styles.unsealBody}>
                  {unsealingCapsule.content}
                </Text>
              </ScrollView>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="合上胶囊"
                onPress={closeCapsuleModal}
                style={styles.unsealCloseBtn}
              >
                <Text style={styles.unsealCloseText}>合上胶囊</Text>
              </Pressable>
            </Animated.View>
          ) : null}
        </View>
      </Modal>
      ) : null}
    </Screen>
  );
}

function formatDurationChip(durationMs: number): string {
  const totalSeconds = Math.max(0, Math.round(durationMs / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function formatDividerTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const timePart = `${hh}:${mm}`;
  const isSameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (isSameDay) return timePart;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate();
  if (isYesterday) return `昨天 ${timePart}`;
  return `${date.getMonth() + 1}月${date.getDate()}日 ${timePart}`;
}

const VideoThumbnailPreview = memo(function VideoThumbnailPreview({
  url,
}: {
  url: string;
}) {
  const player = useVideoPlayer(url, (instance) => {
    instance.loop = false;
    instance.muted = true;
    instance.pause?.();
  });
  return (
    <VideoView
      contentFit="cover"
      nativeControls={false}
      player={player}
      style={StyleSheet.absoluteFill}
    />
  );
});

const VideoThumbnailBubble = memo(function VideoThumbnailBubble({
  url,
  durationMs,
}: {
  url: string | null;
  durationMs: number;
}) {
  const { colors: themeColors, isDark, theme } = useTheme();
  const styles = useMemo(
    () => createStyles(themeColors, isDark, theme),
    [themeColors, isDark, theme],
  );
  return (
    <View accessibilityLabel="视频消息封面" style={styles.videoThumbnail}>
      {url ? <VideoThumbnailPreview url={url} /> : null}
      <View style={styles.videoPlayBadge}>
        <Ionicons name="play" size={24} color={themeColors.white} style={styles.videoPlayIcon} />
      </View>
      {durationMs > 0 ? (
        <View style={styles.videoDurationChip}>
          <Text style={styles.videoDurationText}>
            {formatDurationChip(durationMs)}
          </Text>
        </View>
      ) : null}
    </View>
  );
});

/** P4：把 6 位 hex 转成指定透明度的 rgba（输入栏与页面底色做半透明融合用）。 */
function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function createStyles(themeColors: ThemeColors, isDark: boolean, theme: TimeMateTheme) {
  return StyleSheet.create({
  flex: {
    flex: 1,
  },
  // P4 私聊页 L0 遮光罩：本页没有可缩放的光斑组件（背景是 Screen 的烘焙
  // silk 图，属共享组件不在本次范围），故在内容层下垫一层画布底色，
  // 把光斑强度压到 tokens 的设计值：有效光斑 ≈ orbs[0].opacity ×
  // chatOrbOpacityScale，深色 0.72×0.35≈0.25、浅色 0.85×0.50=0.43，
  // 约等于 spec 上限（深 ≤0.25 / 浅 ≤0.45，深色多 0.002，属取整误差）；
  // token 本身未改动。
  chatDimVeil: {
    backgroundColor: theme.bg.baseGradient[0],
    opacity: 1 - theme.bg.orbs[0].opacity * theme.bg.chatOrbOpacityScale,
  },
  listStage: {
    flex: 1,
    position: 'relative',
  },
  scrollBottomButton: {
    position: 'absolute',
    bottom: spacing.x3,
    alignSelf: 'center',
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: themeColors.surfaceRaised,
    borderWidth: 1,
    borderColor: themeColors.warmBorder,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  scrollUnreadPill: {
    position: 'absolute',
    bottom: spacing.x3,
    alignSelf: 'center',
    minHeight: 36,
    borderRadius: 18,
    paddingHorizontal: spacing.x3,
    backgroundColor: themeColors.amber,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    shadowColor: '#000000',
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  scrollUnreadText: {
    color: themeColors.amberOn,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
  },
  topChrome: {
    zIndex: 10,
    backgroundColor: 'transparent',
  },
  chatStage: {
    flex: 1,
    overflow: 'hidden',
    backgroundColor: 'transparent',
  },
  composerLayer: {
    zIndex: 5,
    // P4：输入栏贴底，背景与页面底色 88% 半透明融合（spec 85%–92%），
    // 上方仅留 0.5px 极细暖色分割线。注意：内层 MessageComposer 的
    // root 仍会盖一层 glassSurfaceStrong（该文件不在本次范围），
    // 分割线与预览区背景由此处保证。
    backgroundColor: hexToRgba(theme.bg.baseGradient[1], 0.88),
    borderTopWidth: 0.5,
    borderTopColor: theme.border.subtle,
  },
  header: {
    minHeight: 68,
    paddingHorizontal: spacing.x4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerButton: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: themeColors.glassSurface,
    borderWidth: 1,
    borderColor: themeColors.glassBorder,
  },
  mamaiUnreadDot: {
    position: 'absolute',
    top: 7,
    right: 7,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: themeColors.danger,
    borderWidth: 1.5,
    borderColor: themeColors.desk,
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
    alignItems: 'center',
    justifyContent: 'center',
  },
  onlineDot: {
    // P4：8dp 在线绿点（theme.semantic.activeText），外圈 1.5px 画布底色
    // 描边（theme.bg.baseGradient[0]）防与头像粘连。
    position: 'absolute',
    right: 0,
    bottom: 1,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: theme.semantic.activeText,
    borderWidth: 1.5,
    borderColor: theme.bg.baseGradient[0],
  },
  partnerName: {
    color: themeColors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '700',
  },
  partnerMeta: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
    lineHeight: 14,
  },
  statusStrip: {
    // P4：沟通状态提示条归入 L1 静谧层（theme.surface.l1 + 细边），无亮斑。
    marginHorizontal: spacing.x5,
    minHeight: 42,
    borderRadius: 14,
    paddingHorizontal: spacing.x3,
    backgroundColor: theme.surface.l1,
    borderWidth: 1,
    borderColor: theme.border.subtle,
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
    color: themeColors.ink,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '600',
  },
  statusAction: {
    // P4：「调整」用品牌强调色 theme.text.accent。
    color: theme.text.accent,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '700',
  },
  currentStatusPanel: {
    borderRadius: radius.medium,
    backgroundColor: themeColors.surfaceRaised,
    borderWidth: 1,
    borderColor: themeColors.line,
    padding: spacing.x3,
    gap: spacing.x2,
  },
  currentStatusLabel: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
    fontWeight: '700',
  },
  currentStatusValue: {
    color: themeColors.ink,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '600',
  },
  extendStatus: {
    minHeight: 40,
    borderRadius: radius.medium,
    backgroundColor: themeColors.amberSoft,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
  },
  extendStatusText: {
    color: themeColors.amberAccentText,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '700',
  },
  reconnectNotice: {
    minHeight: 34,
    marginHorizontal: spacing.x5,
    marginTop: spacing.x2,
    borderRadius: radius.small,
    backgroundColor: themeColors.surface,
    borderWidth: 1,
    borderColor: themeColors.line,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
  },
  reconnectText: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
  },
  messages: {
    paddingHorizontal: spacing.x4,
    paddingTop: spacing.x4,
    paddingBottom: spacing.x4,
    gap: spacing.x4,
  },
  invertedMessages: {
    flexGrow: 1,
    justifyContent: 'flex-end',
  },
  loadingState: {
    minHeight: 180,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x3,
  },
  loadingText: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.small,
  },
  loadError: {
    borderRadius: radius.medium,
    backgroundColor: themeColors.surface,
    borderWidth: 1,
    borderColor: 'rgba(224,122,122,0.35)',
    padding: spacing.x4,
    alignItems: 'center',
    gap: spacing.x3,
  },
  loadErrorText: {
    color: themeColors.danger,
    fontFamily: fonts.body,
    ...typeScale.small,
    textAlign: 'center',
  },
  retryText: {
    color: themeColors.amberAccentText,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
  },
  emptyState: {
    minHeight: 180,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
    paddingHorizontal: spacing.x5,
  },
  emptyTitle: {
    color: themeColors.ink,
    fontFamily: fonts.display,
    ...typeScale.subtitle,
    textAlign: 'center',
  },
  emptyBody: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.small,
    textAlign: 'center',
  },
  bilateralInviteCard: {
    gap: spacing.x2,
  },
  bilateralInviteHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  bilateralInviteTitle: {
    color: themeColors.amberAccentText,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
  },
  bilateralActionBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.x3,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: themeColors.amber,
  },
  bilateralActionText: {
    color: themeColors.amberOn,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
  },
  bilateralRelayTag: {
    color: themeColors.amberAccentText,
    fontFamily: fonts.body,
    fontSize: 10,
    fontWeight: '700',
    marginBottom: 3,
  },
  loadOlder: {
    minHeight: 44,
    alignSelf: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.x3,
  },
  loadOlderText: {
    color: themeColors.amberAccentText,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '600',
  },
  inlineError: {
    color: themeColors.danger,
    fontFamily: fonts.body,
    fontSize: 10,
    textAlign: 'center',
  },
  dayLabel: {
    alignSelf: 'center',
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
    marginBottom: spacing.x1,
  },
  timeDividerRow: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
  },
  timeDividerText: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
    letterSpacing: 0.2,
  },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  messageRowMine: {
    justifyContent: 'flex-end',
  },
  smallAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  messageColumn: {
    maxWidth: '83%',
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
    // P4：对方气泡用 theme.surface.bubbleOther + L1 细边；严禁模糊滤镜
    // 与角落亮斑（本文件气泡本就无此二者，改后仍无）。
    borderBottomLeftRadius: 7,
    backgroundColor: theme.surface.bubbleOther,
    borderWidth: 1,
    borderColor: theme.border.subtle,
  },
  myBubble: {
    // P4：我方气泡用 theme.surface.bubbleSelf + 细金边
    // theme.border.bubbleSelf。
    borderBottomRightRadius: 7,
    backgroundColor: theme.surface.bubbleSelf,
    borderWidth: 1,
    borderColor: theme.border.bubbleSelf,
  },
  stickerBubble: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  mediaBubble: {
    // P4：图片消息固定圆角 16；浅色加极轻暖棕投影，深色加 0.5px
    // 极细半透明白边，防止暗色照片融入背景。
    // 注意：overflow: hidden（圆角裁剪必需）会在 iOS 上裁掉外投影，
    // 浅色阴影以 Android elevation 为准，属平台限制，见 p4-c 记录。
    backgroundColor: 'transparent',
    borderWidth: isDark ? 0.5 : 0,
    borderColor: isDark ? 'rgba(255, 255, 255, 0.35)' : 'transparent',
    paddingHorizontal: 0,
    paddingVertical: 0,
    borderRadius: 16,
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 16,
    overflow: 'hidden',
    shadowColor: '#B88450',
    shadowOpacity: isDark ? 0 : 0.14,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: isDark ? 0 : 2,
  },
  videoThumbnail: {
    width: 220,
    height: 165,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#12100E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoPlayBadge: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: 'rgba(22,20,18,0.68)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoPlayIcon: {
    marginLeft: 3,
  },
  videoDurationChip: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
    backgroundColor: 'rgba(22,20,18,0.72)',
  },
  videoDurationText: {
    color: themeColors.white,
    fontFamily: fonts.body,
    fontSize: 10,
    fontWeight: '700',
  },
  voiceContainer: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  capsuleBubble: {
    minWidth: 232,
    backgroundColor: isDark ? '#2E231B' : 'rgba(255, 245, 232, 0.92)',
    borderWidth: 1,
    borderColor: isDark ? 'rgba(221,161,94,0.46)' : 'rgba(196,136,77,0.44)',
  },
  messageText: {
    color: themeColors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 22,
  },
  myMessageText: {
    // P4：我方气泡文字用 theme.text.primary（浅色为深棕字）。
    color: theme.text.primary,
  },
  capsuleMessage: {
    gap: 6,
  },
  capsuleMessageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  capsuleSealBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: radius.pill,
    backgroundColor: themeColors.amberSoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  capsuleMessageLabel: {
    color: themeColors.amberAccentText,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '700',
  },
  capsuleFavorite: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: themeColors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  capsuleMysteryTitle: {
    color: themeColors.ink,
    fontFamily: fonts.display,
    fontSize: 15,
    fontWeight: '700',
  },
  capsuleMysteryHint: {
    color: themeColors.amberAccentText,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '600',
  },
  stickerText: {
    fontSize: 48,
    lineHeight: 58,
  },
  replyQuote: {
    borderLeftWidth: 3,
    borderLeftColor: themeColors.amber,
    paddingLeft: spacing.x2,
    marginBottom: spacing.x2,
    opacity: 0.85,
  },
  myReplyQuote: {
    borderLeftColor: themeColors.amberAccentText,
  },
  replyQuoteText: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
    lineHeight: 15,
  },
  myReplyQuoteText: {
    color: isDark ? 'rgba(242,235,225,0.85)' : 'rgba(74,58,42,0.85)',
  },
  recalledText: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    fontStyle: 'italic',
  },
  messageImage: {
    width: 220,
    height: 180,
    // P4：图片消息固定圆角 16（外层 mediaBubble 同为 16 并裁剪）。
    borderRadius: 16,
  },
  attachmentCard: {
    minWidth: 210,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x3,
    padding: spacing.x2,
  },
  attachmentCopy: {
    flex: 1,
    gap: 2,
  },
  attachmentTitle: {
    color: themeColors.ink,
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '700',
  },
  attachmentMeta: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
  },
  attachmentFallback: {
    width: 210,
    height: 150,
    borderRadius: radius.medium,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
    backgroundColor: themeColors.surface,
  },
  attachmentFallbackText: {
    color: themeColors.amberAccentText,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '600',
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
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 9,
  },
  deliveryText: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 9,
  },
  failedDelivery: {
    minHeight: 30,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  failedActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x1,
  },
  removeFailedMedia: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: themeColors.surfaceRaised,
  },
  failedDeliveryText: {
    color: themeColors.danger,
    fontFamily: fonts.body,
    fontSize: 10,
    fontWeight: '600',
  },
  pendingMediaBubble: {
    paddingHorizontal: 3,
    paddingVertical: 3,
    overflow: 'hidden',
  },
  pendingMediaImage: {
    width: 180,
    height: 180,
    borderRadius: 15,
  },
  pendingVideo: {
    width: 180,
    height: 120,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
    backgroundColor: themeColors.surfaceRaised,
  },
  pendingVideoText: {
    color: themeColors.ink,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
  },
  composerDock: {
    backgroundColor: 'transparent',
  },
  composerError: {
    paddingHorizontal: spacing.x4,
    paddingTop: spacing.x2,
    color: themeColors.danger,
    fontFamily: fonts.body,
    fontSize: 10,
    textAlign: 'center',
  },
  copyToastPill: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: spacing.x2,
    paddingHorizontal: spacing.x3,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: themeColors.glassSurfaceStrong,
    borderWidth: 1,
    borderColor: themeColors.glassBorder,
  },
  copyToastText: {
    color: themeColors.ink,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '600',
  },
  editComposerPreview: {
    marginHorizontal: spacing.x4,
    marginBottom: spacing.x1,
    minHeight: 48,
    borderRadius: radius.medium,
    backgroundColor: themeColors.glassSurfaceStrong,
    borderWidth: 1,
    borderColor: 'rgba(232,179,115,0.34)',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.x3,
    gap: spacing.x2,
  },
  replyComposerPreview: {
    marginHorizontal: spacing.x4,
    marginBottom: spacing.x1,
    minHeight: 48,
    borderRadius: radius.medium,
    backgroundColor: themeColors.glassSurfaceStrong,
    borderWidth: 1,
    borderColor: themeColors.glassBorder,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.x3,
    gap: spacing.x2,
  },
  replyComposerLine: {
    width: 3,
    alignSelf: 'stretch',
    marginVertical: spacing.x2,
    borderRadius: 2,
    backgroundColor: themeColors.amber,
  },
  replyComposerCopy: {
    flex: 1,
    gap: 1,
  },
  replyComposerLabel: {
    color: themeColors.amberAccentText,
    fontFamily: fonts.body,
    fontSize: 9,
    fontWeight: '700',
  },
  replyComposerText: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
  },
  replyComposerClose: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetAction: {
    minHeight: 70,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x3,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: themeColors.line,
  },
  attachmentGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.x2,
  },
  attachmentAction: {
    width: '18%',
    minWidth: 62,
    minHeight: 78,
    flexGrow: 1,
    borderRadius: radius.medium,
    backgroundColor: themeColors.surfaceRaised,
    borderWidth: 1,
    borderColor: themeColors.line,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x1,
  },
  attachmentActionRecording: {
    backgroundColor: 'rgba(224,122,122,0.16)',
  },
  attachmentActionIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: themeColors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  attachmentActionLabel: {
    color: themeColors.ink,
    fontFamily: fonts.body,
    fontSize: 10,
    fontWeight: '600',
  },
  stickerPicker: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.x1,
  },
  stickerChoice: {
    width: '22%',
    minHeight: 50,
    flexGrow: 1,
    borderRadius: radius.medium,
    backgroundColor: themeColors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stickerChoiceText: {
    fontSize: 25,
  },
  uploadingRow: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
  },
  uploadingText: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
  },
  sheetActionIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetActionCopy: {
    flex: 1,
    gap: 2,
  },
  sheetActionTitle: {
    color: themeColors.ink,
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '700',
  },
  sheetActionBody: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
  },
  sheetDescription: {
    color: themeColors.inkSoft,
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
    borderRadius: 12,
    backgroundColor: themeColors.amberSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionCopy: {
    flex: 1,
    gap: 2,
  },
  optionTitle: {
    color: themeColors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    fontWeight: '700',
  },
  optionBody: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
  },
  replyTimePanel: {
    borderRadius: radius.medium,
    backgroundColor: themeColors.surfaceRaised,
    borderWidth: 1,
    borderColor: themeColors.line,
    padding: spacing.x3,
    gap: spacing.x2,
  },
  replyTimeTitle: {
    color: themeColors.ink,
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '700',
  },
  replyTimeHint: {
    color: themeColors.inkSoft,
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
    backgroundColor: themeColors.surface,
    borderWidth: 1,
    borderColor: themeColors.warmBorder,
    paddingHorizontal: spacing.x3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  replyTimeOptionText: {
    color: themeColors.amberAccentText,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '700',
  },
  statusError: {
    color: themeColors.danger,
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
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
  },
  popoverBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(10, 9, 8, 0.24)',
  },
  popoverCard: {
    position: 'absolute',
    borderRadius: 14,
    backgroundColor: isDark ? 'rgba(34, 30, 27, 0.96)' : 'rgba(255, 248, 239, 0.97)',
    borderWidth: 1,
    borderColor: themeColors.glassBorder,
    paddingHorizontal: spacing.x2,
    paddingVertical: spacing.x2,
    gap: spacing.x1,
    shadowColor: '#000',
    shadowOpacity: 0.42,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  popoverRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  popoverItem: {
    flex: 1,
    minHeight: 54,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 4,
    borderRadius: 10,
  },
  popoverItemWide: {
    flex: 1,
    minHeight: 54,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 6,
    borderRadius: 10,
  },
  popoverLabel: {
    color: themeColors.ink,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '500',
    textAlign: 'center',
  },
  popoverLabelWide: {
    color: themeColors.amberAccentText,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
  },
  popoverDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: themeColors.line,
    marginHorizontal: spacing.x2,
  },
  popoverArrow: {
    position: 'absolute',
    width: 12,
    height: 12,
    backgroundColor: isDark ? 'rgba(34, 30, 27, 0.96)' : 'rgba(255, 248, 239, 0.97)',
    transform: [{ rotate: '45deg' }],
    borderColor: themeColors.glassBorder,
  },
  popoverArrowTop: {
    top: -6,
    borderTopWidth: 1,
    borderLeftWidth: 1,
  },
  popoverArrowBottom: {
    bottom: -6,
    borderRightWidth: 1,
    borderBottomWidth: 1,
  },
  dangerText: {
    color: themeColors.danger,
  },
  actionError: {
    color: themeColors.danger,
    fontFamily: fonts.body,
    fontSize: 11,
    textAlign: 'center',
  },
  unsealBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(10, 9, 8, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.x5,
  },
  unsealCard: {
    width: '100%',
    maxHeight: '78%',
    borderRadius: 24,
    backgroundColor: themeColors.glassSurfaceStrong,
    borderWidth: 1,
    borderColor: themeColors.glassBorder,
    padding: spacing.x5,
    gap: spacing.x3,
  },
  unsealTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  unsealBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.pill,
    backgroundColor: themeColors.amberSoft,
    paddingHorizontal: spacing.x3,
    paddingVertical: 5,
  },
  unsealBadgeText: {
    color: themeColors.amberAccentText,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '700',
  },
  unsealFavBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: themeColors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unsealVoiceBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x3,
    borderRadius: radius.medium,
    backgroundColor: themeColors.glassSurface,
    borderWidth: 1,
    borderColor: themeColors.glassBorder,
    padding: spacing.x3,
  },
  unsealVoiceCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: themeColors.amber,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unsealVoiceCopy: {
    flex: 1,
    gap: 2,
  },
  unsealVoiceTitle: {
    color: themeColors.ink,
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '600',
  },
  unsealVoiceSub: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
  },
  unsealBodyScroll: {
    maxHeight: 200,
  },
  unsealBody: {
    color: themeColors.ink,
    fontFamily: fonts.body,
    fontSize: 16,
    lineHeight: 25,
  },
  unsealCloseBtn: {
    minHeight: 46,
    borderRadius: radius.medium,
    backgroundColor: themeColors.amber,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unsealCloseText: {
    color: themeColors.amberOn,
    fontFamily: fonts.body,
    fontSize: 14,
    fontWeight: '700',
  },
  voiceTranscriptCard: {
    maxWidth: 236,
    borderRadius: 14,
    backgroundColor: themeColors.glassSurfaceStrong,
    borderWidth: 1,
    borderColor: themeColors.glassBorder,
    paddingHorizontal: spacing.x3,
    paddingVertical: spacing.x2,
    gap: 6,
  },
  voiceTranscriptCardMine: {
    borderColor: 'rgba(232,179,115,0.34)',
  },
  voiceTranscriptLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  voiceTranscriptHint: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
  },
  voiceTranscriptBody: {
    color: themeColors.ink,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
  },
  voiceTranscriptActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.x3,
  },
  voiceTranscriptActionText: {
    color: themeColors.amberAccentText,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '600',
  },
  voiceTranscriptMutedAction: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
  },
  voiceTranscriptErrorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.x3,
  },
  voiceTranscriptErrorText: {
    color: themeColors.danger,
    fontFamily: fonts.body,
    fontSize: 12,
  },
  pressed: {
    opacity: 0.8,
  },
});
}
