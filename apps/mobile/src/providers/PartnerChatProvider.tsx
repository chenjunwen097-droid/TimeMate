import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { getConfiguredAuthClient } from '../auth/authClient';
import { createConfirmedMediationMessage } from '../state/mediation';
import { createDemoPartnerMessages, type ChatMessage } from '../state/partnerChat';
import {
  createDefaultChatCacheStorage,
  createPartnerChatClient,
  mapApiMessageToChatMessage,
  mergeMessagesById,
  reconcileServerWindow,
  oldestServerCursor,
  type SendMessageOutcome,
} from '../state/partnerChatClient';
import { useAuth } from './AuthProvider';
import { useCouple } from './CoupleProvider';
import { useGlobalRealtime } from './GlobalRealtimeProvider';

let localMsgCounter = 0;
function nextChatMsgId(prefix: string): string {
  localMsgCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${localMsgCounter.toString(36)}`;
}

export interface PartnerChatContextValue {
  messages: ChatMessage[];
  viewerId: string;
  partnerId: string;
  partnerName: string;
  coupleId: string;
  syncing: boolean;
  lastSyncError: string | null;
  appendMessage: (message: ChatMessage) => void;
  replaceMessage: (next: ChatMessage) => void;
  refreshMessages: () => Promise<void>;
  loadOlderMessages: () => Promise<void>;
  hasMoreOlder: boolean;
  loadingOlder: boolean;
  loadOlderError: string | null;
  sendTextMessage: (input: {
    content: string;
    replyToId?: string | null;
    idempotencyKey?: string;
  }) => Promise<SendMessageOutcome | null>;
  sendMediaMessage: (input: {
    kind: 'voice' | 'image' | 'video' | 'file';
    uri: string;
    filename?: string;
    durationSec?: number;
    fileSizeBytes?: number | null;
    replyToId?: string | null;
  }) => Promise<boolean>;
  editMessageLive: (messageId: string, content: string) => Promise<boolean>;
  recallMessageLive: (messageId: string) => Promise<boolean>;
  favoriteMessageLive: (messageId: string, enabled: boolean) => Promise<boolean>;
  deleteMessageLive: (messageId: string) => Promise<boolean>;
  markMessageRead: (messageId: string) => Promise<void>;
  /**
   * Resolves only after the server confirms (`sent`), in local demo mode
   * (`demo`), or honestly reports `failed` / `support` with the optimistic
   * bubble removed — never claims a send the server did not accept.
   */
  sendConfirmedMediationMessage: (input: {
    content: string;
    mediationSessionId: string;
    idempotencyKey?: string;
  }) => Promise<'sent' | 'demo' | 'support' | 'failed'>;
  acceptBilateralInvitation: (invitationId: string) => Promise<boolean>;
  sendBilateralInviteMessage: (onSent?: (invitationId: string) => void) => Promise<boolean>;
}

// The existing /bilateral/accept endpoint closes pending invitations after one day.
const INVITE_WINDOW_MS = 24 * 60 * 60 * 1000;
const inviteDeadline = (message: ChatMessage) => Date.parse(message.createdAt) + INVITE_WINDOW_MS;

// Invitations are separate server records. Local ids never enter the message API.
function invitationCard(id: string, coupleId: string, senderId: string, createdAt = Date.now()): ChatMessage {
  return {
    id: 'local-invite-' + id, coupleId, senderId, messageType: 'bilateral_invite',
    content: '想和你一起把刚才没说完的话，慢慢说清楚。',
    createdAt: new Date(createdAt).toISOString(), source: 'chat',
    mediaUrl: null, mediationSessionId: null, replyToId: null, editedAt: null,
    recalledAt: null, favoriteAt: null, capsule: null,
  };
}

const PartnerChatContext = createContext<PartnerChatContextValue | null>(null);

export interface PartnerChatProviderProps {
  children: ReactNode;
}

/**
 * Shared single source of truth for the partner main chat timeline (`ADR-0002`).
 * Mounted once at app root so `/conversation` and `/mediation` render and mutate
 * the exact same message stream with zero isolation.
 */
export function PartnerChatProvider({ children }: PartnerChatProviderProps) {
  const { user } = useAuth();
  const { couple, isPaired } = useCouple();
  const { status: realtimeStatus, subscribe } = useGlobalRealtime();

  const viewerId = user?.id ?? 'me';
  const partnerId = couple?.partnerId ?? 'partner';
  const partnerName = couple?.partnerNickname ?? '你的伴侣';
  const coupleId = couple?.id ?? 'demo-couple';

  const authClient = getConfiguredAuthClient();
  const liveEnabled = Boolean(authClient && isPaired && user && couple);

  const cacheRef = useRef(createDefaultChatCacheStorage());
  const chatClient = useMemo(
    () => (authClient ? createPartnerChatClient(authClient.apiClient) : null),
    [authClient],
  );

  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    liveEnabled ? [] : createDemoPartnerMessages(Date.now(), viewerId, partnerId),
  );
  const [syncing, setSyncing] = useState(false);
  const [inviteSyncError, setInviteSyncError] = useState<string | null>(null);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);
  const [hasMoreOlder, setHasMoreOlder] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const loadingOlderRef = useRef(false);
  // A new scope on each switch also rejects old results after A → B → A.
  const sessionScope = useMemo(() => ({
    // A broadcast can precede the sender's POST response.
    acceptedByPartner: new Set<string>(),
  }), [viewerId, partnerId, coupleId, liveEnabled]);
  const identityRef = useRef(sessionScope);
  identityRef.current = sessionScope;
  const [messagesScope, setMessagesScope] = useState(sessionScope);
  const exhaustedOlderRef = useRef(false);
  const [loadOlderError, setLoadOlderError] = useState<string | null>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  messagesRef.current = messages;

  // Only one timer is needed, even when several requests are outstanding.
  useEffect(() => {
    if (!liveEnabled || messagesScope !== sessionScope) return;
    const pending = (m: ChatMessage) => m.messageType === 'bilateral_invite'
      && !m.invitationAccepted && !m.invitationExpired;
    const next = messages.reduce((t, m) => pending(m) ? Math.min(t, inviteDeadline(m)) : t, Infinity);
    if (!Number.isFinite(next)) return;
    const expire = () => {
      const now = Date.now();
      if (identityRef.current !== sessionScope) return;
      setMessages(prev => prev.map(m => pending(m) && inviteDeadline(m) <= now
        ? { ...m, invitationExpired: true } : m));
    };
    if (next <= Date.now()) return expire();
    const timer = setTimeout(expire, next - Date.now());
    return () => clearTimeout(timer);
  }, [liveEnabled, messages, messagesScope, sessionScope]);

  const mergeInvites = useCallback((cards: ChatMessage[]) => {
    if (!cards.length || sessionScope !== identityRef.current) return;
    setMessages(prev => {
      if (sessionScope !== identityRef.current) return prev;
      const confirmed = new Set(prev.filter(m => m.invitationAccepted).map(m => m.id));
      return mergeMessagesById(prev, cards.map(card => ({
        ...card,
        invitationAccepted: card.invitationAccepted || confirmed.has(card.id)
          || (card.senderId === viewerId && sessionScope.acceptedByPartner.has(card.id)),
      })));
    });
  }, [sessionScope, viewerId]);

  // An explicit invitation does not require permission to monitor chat. Reconcile
  // on connect/resync even if the recipient was offline when it was sent.
  const refreshInvites = useCallback(async () => {
    if (!liveEnabled || !authClient || sessionScope !== identityRef.current) return;
    try {
      const rows = await authClient.apiClient.request<Record<string, unknown>[]>({
        method: 'GET', path: '/api/v1/bilateral/invitations',
      });
      if (!Array.isArray(rows) || sessionScope !== identityRef.current) return;
      const cards: ChatMessage[] = [];
      for (const row of rows) {
        const sender = row?.senderId ?? row?.sender_id;
        const id = row?.id;
        const timestamp = Number(row?.createdAt ?? row?.created_at) * 1000;
        if (typeof id !== 'string' || !id.trim() || (row.coupleId ?? row.couple_id) !== coupleId
          || (sender !== partnerId && sender !== viewerId)
          || !Number.isFinite(timestamp) || timestamp <= Date.now() - INVITE_WINDOW_MS || !Number.isFinite(new Date(timestamp).valueOf())) continue;
        const card = invitationCard(id, coupleId, sender, timestamp);
        card.invitationAccepted = Boolean(row.acceptedAt ?? row.accepted_at);
        cards.push(card);
      }
      mergeInvites(cards);
      setInviteSyncError(null);
    } catch {
      // Keep known invitations and allow retry on the next sync.
      if (sessionScope === identityRef.current) setInviteSyncError('沟通邀请同步失败，请刷新重试');
    }
  }, [liveEnabled, authClient, sessionScope, partnerId, viewerId, coupleId, mergeInvites]);

  const refreshMessages = useCallback(async () => {
    if (!liveEnabled || !chatClient) {
      return;
    }
    const identity = identityRef.current;
    void refreshInvites();
    setSyncing(true);
    try {
      const rows = await chatClient.listMessages({ limit: 100 });
      if (identity !== identityRef.current) return;
      setMessages((prev) => {
        const merged = reconcileServerWindow(prev, rows, rows.length < 100);
        void cacheRef.current.save(viewerId, coupleId, merged);
        return merged;
      });
      if (rows.length < 100) {
        exhaustedOlderRef.current = true;
        setHasMoreOlder(false);
      } else if (!exhaustedOlderRef.current) {
        setHasMoreOlder(true);
      }
      setLastSyncError(null);
    } catch (err) {
      setLastSyncError(err instanceof Error ? err.message : '消息同步失败');
    } finally {
      setSyncing(false);
    }
  }, [liveEnabled, chatClient, viewerId, coupleId, refreshInvites]);

  const loadOlderMessages = useCallback(async () => {
    if (!liveEnabled || !chatClient || loadingOlderRef.current) return;
    const cursor = oldestServerCursor(messagesRef.current);
    if (!cursor) return; // first refresh not back yet; not exhaustion
    loadingOlderRef.current = true;
    setLoadingOlder(true);
    const identity = identityRef.current;
    try {
      const rows = await chatClient.listMessages({ limit: 50, before: cursor });
      if (identity !== identityRef.current) return;
      setLoadOlderError(null);
      if (rows.length < 50) {
        exhaustedOlderRef.current = true;
        setHasMoreOlder(false);
      }
      if (rows.length > 0) {
        setMessages((prev) => {
          const next = mergeMessagesById(prev, rows);
          void cacheRef.current.save(viewerId, coupleId, next);
          return next;
        });
      }
    } catch {
      setLoadOlderError('更早的消息加载失败，点这里重试');
    } finally {
      if (identity === identityRef.current) {
        loadingOlderRef.current = false;
        setLoadingOlder(false);
      }
    }
  }, [liveEnabled, chatClient, viewerId, coupleId]);

  // Reset timeline on user / couple identity change and hydrate isolated cache when live.
  useEffect(() => {
    setMessagesScope(sessionScope);
    setInviteSyncError(null);
    if (!liveEnabled) {
      setMessages(createDemoPartnerMessages(Date.now(), viewerId, partnerId));
      setLastSyncError(null);
      return;
    }
    let cancelled = false;
    setMessages([]);
    setHasMoreOlder(true);
    exhaustedOlderRef.current = false;
    loadingOlderRef.current = false;
    setLoadingOlder(false);
    setLoadOlderError(null);
    void cacheRef.current.load(viewerId, coupleId).then((cached) => {
      if (cancelled || cached.length === 0) return;
      setMessages((prev) => mergeMessagesById(prev, cached.filter(m => m.messageType !== 'bilateral_invite')));
    });
    void refreshMessages();
    return () => {
      cancelled = true;
    };
  }, [liveEnabled, viewerId, partnerId, coupleId, refreshMessages, sessionScope]);

  // Subscribe to live WS events (`message.new`, `message.updated`, `message.read`, `resync`).
  useEffect(() => {
    if (!liveEnabled) {
      return;
    }
    return subscribe((event) => {
      if (sessionScope !== identityRef.current) return;
      if (event.type === 'bilateral.invite' || event.type === 'bilateral.accept') {
        const payload = event.payload as { userId?: string; user_id?: string; invitationId?: string; invitation_id?: string };
        const id = payload?.invitationId ?? payload?.invitation_id;
        const actor = payload?.userId ?? payload?.user_id;
        if (typeof id !== 'string' || !id.trim()) return;
        if (event.type === 'bilateral.invite') {
          if (actor === partnerId) mergeInvites([invitationCard(id, coupleId, partnerId)]);
          return;
        }
        if (actor !== partnerId && actor !== viewerId) return;
        const localId = 'local-invite-' + id;
        if (actor === partnerId) sessionScope.acceptedByPartner.add(localId);
        setMessages(prev => prev.map(msg =>
          msg.messageType === 'bilateral_invite' && msg.senderId !== actor && msg.id === localId
            ? { ...msg, invitationAccepted: true, invitationExpired: false } : msg,
        ));
        return;
      }
      if (event.type === 'resync') {
        void refreshMessages();
        return;
      }
      if (event.type === 'message.new' || event.type === 'message.updated') {
        const payload = event.payload as Record<string, unknown> | null;
        if (!payload || typeof payload !== 'object') return;
        const incoming = mapApiMessageToChatMessage(payload);
        if (!incoming.id) return;
        setMessages((prev) => {
          const next = mergeMessagesById(prev, [incoming]);
          void cacheRef.current.save(viewerId, coupleId, next);
          return next;
        });
        return;
      }
      if (event.type === 'message.read') {
        void refreshMessages();
      }
    });
  }, [liveEnabled, subscribe, refreshMessages, viewerId, coupleId, sessionScope, partnerId, mergeInvites]);

  // Safety-net HTTP poll while WS is not connected so partner messages still arrive.
  useEffect(() => {
    if (!liveEnabled || realtimeStatus === 'connected') {
      return;
    }
    const timer = setInterval(() => {
      void refreshMessages();
    }, 5000);
    return () => clearInterval(timer);
  }, [liveEnabled, realtimeStatus, refreshMessages]);

  const appendMessage = useCallback(
    (message: ChatMessage) => {
      setMessages((prev) => {
        const next = mergeMessagesById(prev, [message]);
        if (liveEnabled) {
          void cacheRef.current.save(viewerId, coupleId, next);
        }
        return next;
      });
    },
    [liveEnabled, viewerId, coupleId],
  );

  const replaceMessage = useCallback(
    (nextMsg: ChatMessage) => {
      setMessages((prev) => {
        const next = prev.map((m) => (m.id === nextMsg.id ? nextMsg : m));
        if (liveEnabled) {
          void cacheRef.current.save(viewerId, coupleId, next);
        }
        return next;
      });
    },
    [liveEnabled, viewerId, coupleId],
  );

  const sendTextMessage = useCallback(
    async (input: {
      content: string;
      replyToId?: string | null;
      idempotencyKey?: string;
    }): Promise<SendMessageOutcome | null> => {
      if (!liveEnabled || !chatClient || sessionScope !== identityRef.current) {
        return null;
      }
      const outcome = await chatClient.sendMessage({
        content: input.content,
        messageType: 'text',
        replyToId: input.replyToId,
        idempotencyKey: input.idempotencyKey,
      });
      if (sessionScope !== identityRef.current) return null;
      if (outcome.kind === 'message') {
        setMessages((prev) => {
          if (sessionScope !== identityRef.current) return prev;
          const next = mergeMessagesById(prev, [outcome.message]);
          void cacheRef.current.save(viewerId, coupleId, next);
          return next;
        });
      }
      return outcome;
    },
    [liveEnabled, chatClient, viewerId, coupleId, sessionScope],
  );

  const markMessageRead = useCallback(
    async (messageId: string) => {
      if (!liveEnabled || !chatClient) {
        return;
      }
      try {
        await chatClient.markRead(messageId);
      } catch {
        // Non-fatal; next resync/refresh reconciles receipts.
      }
    },
    [liveEnabled, chatClient],
  );

  const sendConfirmedMediationMessage = useCallback(
    async (input: {
      content: string;
      mediationSessionId: string;
      idempotencyKey?: string;
    }): Promise<'sent' | 'demo' | 'support' | 'failed'> => {
      if (sessionScope !== identityRef.current) return 'failed';
      const msg = createConfirmedMediationMessage({
        id: nextChatMsgId('local-med'),
        coupleId,
        senderId: viewerId,
        content: input.content,
        mediationSessionId: input.mediationSessionId,
      });
      setMessages((prev) => [...prev, msg]);
      if (!liveEnabled || !chatClient) {
        return 'demo';
      }
      try {
        const outcome = await chatClient.sendMessage({
          content: input.content,
          messageType: 'text',
          source: 'mediation',
          confirmed: true,
          idempotencyKey: input.idempotencyKey,
        });
        if (sessionScope !== identityRef.current) return 'failed';
        if (outcome.kind === 'message') {
          setMessages((prev) => {
            if (sessionScope !== identityRef.current) return prev;
            const withoutOptimistic = prev.filter((m) => m.id !== msg.id);
            const next = mergeMessagesById(withoutOptimistic, [outcome.message]);
            void cacheRef.current.save(viewerId, coupleId, next);
            return next;
          });
          return 'sent';
        }
        // Safety support card: nothing was delivered to the partner.
        setMessages((prev) => prev.filter((m) => m.id !== msg.id));
        return 'support';
      } catch {
        if (sessionScope !== identityRef.current) return 'failed';
        // Honest failure: remove the optimistic bubble so the stream never
        // shows a message the partner did not receive. The caller keeps
        // the private choice panel for retry (same idempotency key).
        setMessages((prev) => prev.filter((m) => m.id !== msg.id));
        return 'failed';
      }
    },
    [coupleId, viewerId, liveEnabled, chatClient, sessionScope],
  );

  const sendBilateralInviteMessage = useCallback(async (onSent?: (id: string) => void): Promise<boolean> => {
    if (!liveEnabled || !authClient || sessionScope !== identityRef.current) return false;
    let id: string | undefined;
    try {
      const response = await authClient.apiClient.request<{ invitation_id?: string; invitationId?: string }>({
        method: 'POST',
        path: '/api/v1/bilateral/invite',
        idempotent: true,
        idempotencyKey: `bilat-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
        body: {},
      });
      id = response?.invitationId ?? response?.invitation_id;
    } catch {
      return false;
    }
    if (sessionScope !== identityRef.current || typeof id !== 'string' || !id.trim()) return false;
    // The bubble says “已发出”, so only append it after the server confirms.
    mergeInvites([invitationCard(id, coupleId, viewerId)]);
    onSent?.(id);
    return true;
  }, [coupleId, viewerId, liveEnabled, authClient, sessionScope, mergeInvites]);

  const acceptBilateralInvitation = useCallback(async (id: string) => {
    if (!liveEnabled || !authClient || sessionScope !== identityRef.current) return false;
    const target = messagesRef.current.find(m => m.messageType === 'bilateral_invite'
      && m.id === 'local-invite-' + id && m.senderId === partnerId && m.coupleId === coupleId);
    if (!target) return false;
    if (target.invitationAccepted) return true;
    if (target.invitationExpired || inviteDeadline(target) <= Date.now()) return false;
    try {
      const response = await authClient.apiClient.request<{
        invitationId?: string; invitation_id?: string; userId?: string; user_id?: string;
      }>({
        method: 'POST', path: '/api/v1/bilateral/accept', body: { invitation_id: id },
        idempotent: true, idempotencyKey: 'accept-' + id,
      });
      if (sessionScope !== identityRef.current || (response?.invitationId ?? response?.invitation_id) !== id
        || (response?.userId ?? response?.user_id) !== viewerId) return false;
      mergeInvites([{ ...target, invitationAccepted: true, invitationExpired: false }]);
      return true;
    } catch {
      void refreshInvites();
      return false;
    }
  }, [liveEnabled, authClient, sessionScope, partnerId, coupleId, viewerId, mergeInvites, refreshInvites]);

  const sendMediaMessage = useCallback(
    async (input: {
      kind: 'voice' | 'image' | 'video' | 'file';
      uri: string;
      filename?: string;
      durationSec?: number;
      fileSizeBytes?: number | null;
      replyToId?: string | null;
    }): Promise<boolean> => {
      if (!liveEnabled || !authClient || sessionScope !== identityRef.current) {
        return false;
      }
      const extFromName = (input.filename ?? input.uri.split('?')[0])
        .split('.')
        .pop()
        ?.toLowerCase();
      const defaultExt =
        input.kind === 'voice'
          ? 'm4a'
          : input.kind === 'video'
            ? 'mp4'
            : input.kind === 'file'
              ? 'pdf'
              : 'jpg';
      const safeExt =
        extFromName && /^[a-z0-9]{2,5}$/.test(extFromName) ? extFromName : defaultExt;
      const filename = input.filename?.trim() || `${input.kind}.${safeExt}`;
      try {
        const blob = await (await fetch(input.uri)).blob();
        if (sessionScope !== identityRef.current) return false;
        const presigned = await authClient.apiClient.request<{
          object_key?: string;
          url?: string;
        }>({
          method: 'POST',
          path: '/api/v1/media/presign',
          body: {
            kind: input.kind,
            filename,
            size: input.fileSizeBytes ?? blob.size,
            ...(input.kind === 'voice' || input.kind === 'video'
              ? { duration: Math.max(1, Math.min(60, Math.round(input.durationSec ?? 1))) }
              : {}),
          },
        });
        if (sessionScope !== identityRef.current || !presigned?.object_key || !presigned?.url) return false;
        const put = await fetch(presigned.url, { method: 'PUT', body: blob });
        if (!put.ok || sessionScope !== identityRef.current) return false;
        const created = await authClient.apiClient.request<Record<string, unknown>>({
          method: 'POST',
          path: '/api/v1/messages',
          idempotent: true,
          idempotencyKey: `media-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
          body: {
            message_type: input.kind,
            content: presigned.object_key,
            ...(input.replyToId ? { reply_to_id: input.replyToId } : {}),
          },
        });
        if (sessionScope !== identityRef.current || !created || created.type === 'support') return false;
        const mapped = mapApiMessageToChatMessage(created);
        if (mapped) {
          appendMessage({
            ...mapped,
            mediaUrl: input.uri,
            ...(input.durationSec ? { voiceDurationSec: input.durationSec } : {}),
            ...(input.filename ? { fileName: input.filename } : {}),
            ...(input.fileSizeBytes ? { fileSizeBytes: input.fileSizeBytes } : {}),
          });
        }
        return true;
      } catch {
        return false;
      }
    },
    [liveEnabled, authClient, appendMessage, sessionScope],
  );

  const editMessageLive = useCallback(
    async (messageId: string, content: string): Promise<boolean> => {
      if (!liveEnabled || !authClient) return false;
      try {
        await authClient.apiClient.request({
          method: 'POST',
          path: `/api/v1/messages/${encodeURIComponent(messageId)}/edit`,
          body: { content },
        });
        return true;
      } catch {
        return false;
      }
    },
    [liveEnabled, authClient],
  );

  const recallMessageLive = useCallback(
    async (messageId: string): Promise<boolean> => {
      if (!liveEnabled || !authClient) return false;
      try {
        await authClient.apiClient.request({
          method: 'POST',
          path: `/api/v1/messages/${encodeURIComponent(messageId)}/recall`,
          body: {},
        });
        return true;
      } catch {
        return false;
      }
    },
    [liveEnabled, authClient],
  );

  const favoriteMessageLive = useCallback(
    async (messageId: string, enabled: boolean): Promise<boolean> => {
      if (!liveEnabled || !authClient) return false;
      try {
        await authClient.apiClient.request({
          method: 'POST',
          path: `/api/v1/messages/${encodeURIComponent(messageId)}/favorite`,
          body: { enabled },
        });
        return true;
      } catch {
        return false;
      }
    },
    [liveEnabled, authClient],
  );

  const deleteMessageLive = useCallback(
    async (messageId: string): Promise<boolean> => {
      if (!liveEnabled || !authClient) return false;
      try {
        await authClient.apiClient.request({
          method: 'POST',
          path: `/api/v1/messages/${encodeURIComponent(messageId)}/delete`,
          body: {},
        });
        return true;
      } catch {
        return false;
      }
    },
    [liveEnabled, authClient],
  );

  const value = useMemo<PartnerChatContextValue>(
    () => ({
      messages: messagesScope === sessionScope ? messages : [],
      viewerId,
      partnerId,
      partnerName,
      coupleId,
      syncing,
      lastSyncError: lastSyncError ?? inviteSyncError,
      appendMessage,
      replaceMessage,
      refreshMessages,
      loadOlderMessages,
      hasMoreOlder,
      loadingOlder,
      loadOlderError,
      sendTextMessage,
      sendMediaMessage,
      editMessageLive,
      recallMessageLive,
      favoriteMessageLive,
      deleteMessageLive,
      markMessageRead,
      sendConfirmedMediationMessage,
      acceptBilateralInvitation,
      sendBilateralInviteMessage,
    }),
    [
      messages,
      messagesScope,
      sessionScope,
      viewerId,
      partnerId,
      partnerName,
      coupleId,
      syncing,
      inviteSyncError,
      lastSyncError,
      appendMessage,
      replaceMessage,
      refreshMessages,
      loadOlderMessages,
      hasMoreOlder,
      loadingOlder,
      loadOlderError,
      sendTextMessage,
      sendMediaMessage,
      editMessageLive,
      recallMessageLive,
      favoriteMessageLive,
      deleteMessageLive,
      markMessageRead,
      sendConfirmedMediationMessage,
      acceptBilateralInvitation,
      sendBilateralInviteMessage,
    ],
  );

  return <PartnerChatContext.Provider value={value}>{children}</PartnerChatContext.Provider>;
}

export function usePartnerChat(): PartnerChatContextValue {
  const ctx = useContext(PartnerChatContext);
  if (!ctx) {
    throw new Error('usePartnerChat must be used inside PartnerChatProvider');
  }
  return ctx;
}
