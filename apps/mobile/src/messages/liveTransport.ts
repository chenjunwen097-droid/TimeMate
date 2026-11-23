import { Platform } from 'react-native';

import {
  deleteMessage,
  editTextMessage,
  getMessagePage,
  markTextMessageRead,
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
    markRead: (messageId) => markTextMessageRead(request, messageId),
    subscribe(handlers: MessageEventHandlers) {
      if (!effectiveSocketFactory) {
        return () => undefined;
      }

      let socket: SocketLike | null = null;
      let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
      let isClosed = false;

      const connect = () => {
        if (isClosed) return;
        const isWeb = platform === 'web';
        socket = effectiveSocketFactory(
          websocketUrl(baseUrl, coupleId),
          isWeb
            ? ['timemate', `access-token.${accessToken}`]
            : undefined,
          isWeb
            ? undefined
            : { headers: { Authorization: `Bearer ${accessToken}` } },
        );
        socket.addEventListener('open', () => {
          handlers.onConnected?.();
        });
        socket.addEventListener('message', (event) => {
          if (typeof event.data !== 'string') return;
          const parsed = parseSocketEvent(event.data);
          if (parsed?.type === 'message.new') handlers.onMessage(parsed.data);
          if (parsed?.type === 'message.read') handlers.onRead(parsed.data);
          if (parsed?.type === 'relationship.state_card') {
            handlers.onRelationshipStateCard?.(parsed.data);
          }
        });
        socket.addEventListener('close', () => {
          handlers.onDisconnected?.();
          if (isClosed || reconnectTimer) return;
          reconnectTimer = setTimeout(() => {
            reconnectTimer = null;
            connect();
          }, reconnectDelayMs);
        });
      };

      connect();

      return () => {
        isClosed = true;
        if (reconnectTimer) clearTimeout(reconnectTimer);
        socket?.close();
      };
    },
  };
}
