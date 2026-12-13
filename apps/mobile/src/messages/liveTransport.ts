import { Platform } from 'react-native';

import {
  deleteMessage,
  editTextMessage,
  getMessagePage,
  markMessagesReadBatch,
  markTextMessageRead,
  openCapsuleMessage,
  sendSharedMessage,
  setMessageFavorite,
  sendTextMessage,
  transcribeVoiceMessage,
} from '@/api/messages';
import { apiBaseUrl } from '@/api/client';
import type { AuthenticatedRequest } from '@/api/client';

import type {
  ConversationTransport,
  MessageEventHandlers,
  RealtimeMessageEvent,
} from './transport';

interface SocketLike {
  addEventListener: (
    type: 'open' | 'message' | 'close' | 'error',
    listener: (event: { data?: string }) => void,
  ) => void;
  send?: (data: string) => void;
  close: () => void;
}

type SocketFactory = (
  url: string,
  protocols?: string | string[],
  options?: { headers: Record<string, string> },
) => SocketLike;

interface LiveConversationTransportOptions {
  request: AuthenticatedRequest;
  accessToken: string;
  coupleId: string;
  apiBaseUrl?: string;
  platform?: string;
  reconnectDelayMs?: number;
  maxReconnectDelayMs?: number;
  heartbeatIntervalMs?: number;
  pongTimeoutMs?: number;
  socketFactory?: SocketFactory;
}

const nativeSocketFactory: SocketFactory = (url, protocols, options) =>
  new (globalThis.WebSocket as unknown as new (
    url: string,
    protocols?: string | string[] | null,
    options?: { headers: Record<string, string> },
  ) => SocketLike)(
    url,
    protocols ?? null,
    options,
  );

function websocketUrl(baseUrl: string, coupleId: string): string {
  const socketBase = baseUrl
    .replace(/^https:/, 'wss:')
    .replace(/^http:/, 'ws:')
    .replace(/\/+$/, '');
  return `${socketBase}/api/v1/messages/live/${encodeURIComponent(coupleId)}`;
}

function parseSocketEvent(data: string): RealtimeMessageEvent | null {
  try {
    const event = JSON.parse(data) as Partial<RealtimeMessageEvent>;
    if (
      (event.type === 'message.new' ||
        event.type === 'message.read' ||
        event.type === 'relationship.state_card') &&
      event.data
    ) {
      return event as RealtimeMessageEvent;
    }
  } catch {
    return null;
  }
  return null;
}

export function createLiveConversationTransport({
  request,
  accessToken,
  coupleId,
  apiBaseUrl: baseUrl = apiBaseUrl,
  platform = Platform.OS,
  reconnectDelayMs = 1200,
  maxReconnectDelayMs = 15_000,
  heartbeatIntervalMs = 25_000,
  pongTimeoutMs = 10_000,
  socketFactory,
}: LiveConversationTransportOptions): ConversationTransport {
  const effectiveSocketFactory =
    socketFactory ??
    (typeof globalThis.WebSocket === 'function' ? nativeSocketFactory : null);

  return {
    loadPage: (cursor) => getMessagePage(request, cursor),
    sendMessage: (content, idempotencyKey) =>
      sendTextMessage(request, content, idempotencyKey),
    sendRichMessage: (message, idempotencyKey) =>
      sendSharedMessage(request, message, idempotencyKey),
    editMessage: (messageId, content) =>
      editTextMessage(request, messageId, content),
    setFavorite: (messageId, favorite) =>
      setMessageFavorite(request, messageId, favorite),
    deleteMessage: (messageId, scope) =>
      deleteMessage(request, messageId, scope),
    transcribeVoiceMessage: (messageId) =>
      transcribeVoiceMessage(request, messageId),
    openCapsule: (messageId) => openCapsuleMessage(request, messageId),
    markRead: (messageId) => markTextMessageRead(request, messageId),
    markReadBatch: async (messageIds) => {
      await markMessagesReadBatch(request, messageIds);
    },
    subscribe(handlers: MessageEventHandlers) {
      if (!effectiveSocketFactory) {
        return () => undefined;
      }

      let socket: SocketLike | null = null;
      let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
      let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
      let pongTimer: ReturnType<typeof setTimeout> | null = null;
      let reconnectAttempt = 0;
      let isClosed = false;

      const clearHeartbeat = () => {
        if (heartbeatTimer) {
          clearInterval(heartbeatTimer);
          heartbeatTimer = null;
        }
        if (pongTimer) {
          clearTimeout(pongTimer);
          pongTimer = null;
        }
      };

      const scheduleReconnect = () => {
        if (isClosed || reconnectTimer) return;
        const baseDelay = Math.min(
          reconnectDelayMs * 2 ** reconnectAttempt,
          maxReconnectDelayMs,
        );
        const jitter =
          reconnectAttempt > 0 && !process.env.JEST_WORKER_ID
            ? Math.floor(Math.random() * 400)
            : 0;
        reconnectAttempt += 1;
        reconnectTimer = setTimeout(() => {
          reconnectTimer = null;
          connect();
        }, baseDelay + jitter);
      };

      const connect = () => {
        if (isClosed) return;
        clearHeartbeat();
        const isWeb = platform === 'web';
        const activeSocket = effectiveSocketFactory(
          websocketUrl(baseUrl, coupleId),
          isWeb
            ? ['timemate', `access-token.${accessToken}`]
            : undefined,
          isWeb
            ? undefined
            : { headers: { Authorization: `Bearer ${accessToken}` } },
        );
        socket = activeSocket;
        activeSocket.addEventListener('open', () => {
          if (isClosed || socket !== activeSocket) return;
          reconnectAttempt = 0;
          handlers.onConnected?.();
          if (typeof activeSocket.send === 'function' && heartbeatIntervalMs > 0) {
            heartbeatTimer = setInterval(() => {
              if (isClosed || socket !== activeSocket) return;
              try {
                activeSocket.send?.('ping');
              } catch {
                activeSocket.close();
                return;
              }
              if (pongTimer) clearTimeout(pongTimer);
              pongTimer = setTimeout(() => {
                pongTimer = null;
                if (!isClosed && socket === activeSocket) {
                  activeSocket.close();
                }
              }, pongTimeoutMs);
            }, heartbeatIntervalMs);
          }
        });
        activeSocket.addEventListener('message', (event) => {
          if (pongTimer) {
            clearTimeout(pongTimer);
            pongTimer = null;
          }
          if (typeof event.data !== 'string') return;
          try {
            const raw = JSON.parse(event.data) as { type?: string };
            if (raw?.type === 'pong') return;
          } catch {
            return;
          }
          const parsed = parseSocketEvent(event.data);
          if (parsed?.type === 'message.new') handlers.onMessage(parsed.data);
          if (parsed?.type === 'message.read') handlers.onRead(parsed.data);
          if (parsed?.type === 'relationship.state_card') {
            handlers.onRelationshipStateCard?.(parsed.data);
          }
        });
        // error/close 统一幂等 teardown：先摘 socket 再 close()，
        // 防 close() 同步再派发 error 时递归（同 dollLight CI 问题）。
        const onSocketDown = () => {
          if (socket !== activeSocket) return;
          socket = null;
          clearHeartbeat();
          if (!isClosed) handlers.onDisconnected?.();
          scheduleReconnect();
          try {
            activeSocket.close();
          } catch {
            // 已关闭的 socket 忽略
          }
        };
        activeSocket.addEventListener('error', onSocketDown);
        activeSocket.addEventListener('close', onSocketDown);
      };

      connect();

      return () => {
        isClosed = true;
        clearHeartbeat();
        if (reconnectTimer) {
          clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
        const closing = socket;
        socket = null;
        closing?.close();
      };
    },
  };
}
