import { createLiveConversationTransport } from '@/messages/liveTransport';
import { RealtimeMessage } from '@/messages/transport';

const aliceId = 'user-alice';
const bobId = 'user-bob';

function message(id: string, senderId: string, content: string): RealtimeMessage {
  return {
    id,
    couple_id: 'couple-1',
    sender_id: senderId,
    content,
    message_type: 'text',
    created_at: '2026-11-15T10:00:00Z',
  };
}

class FakeSocket {
  readonly listeners = new Map<string, ((event: { data?: string }) => void)[]>();
  closed = false;

  addEventListener(type: string, listener: (event: { data?: string }) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }

  close() {
    this.closed = true;
  }

  emit(type: string, event: { data?: string } = {}) {
    this.listeners.get(type)?.forEach((listener) => listener(event));
  }
}

describe('live conversation transport', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('uses REST cursor pagination and sends an idempotency key', async () => {
    const request = jest
      .fn()
      .mockResolvedValueOnce({
        items: [message('message-1', bobId, '先加载这一页。')],
        next_cursor: 'cursor-1',
      })
      .mockResolvedValueOnce(message('message-2', aliceId, '发送这一条。'));
    const transport = createLiveConversationTransport({
      request,
      accessToken: 'access-token',
      coupleId: 'couple-1',
      socketFactory: () => new FakeSocket() as unknown as WebSocket,
    });

    await transport.loadPage('cursor-0');
    await transport.sendMessage('发送这一条。', 'idempotency-1');

    expect(request).toHaveBeenNthCalledWith(
      1,
      '/api/v1/messages?limit=30&cursor=cursor-0',
    );
    expect(request).toHaveBeenNthCalledWith(2, '/api/v1/messages', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'idempotency-1' },
      body: JSON.stringify({ content: '发送这一条。', message_type: 'text' }),
    });
  });

  it('authenticates the websocket, parses events, and reconnects after disconnect', () => {
    jest.useFakeTimers();
    const sockets: FakeSocket[] = [];
    const socketFactory = jest.fn(() => {
      const socket = new FakeSocket();
      sockets.push(socket);
      return socket as unknown as WebSocket;
    });
    const onMessage = jest.fn();
    const onRead = jest.fn();
    const onConnected = jest.fn();
    const onDisconnected = jest.fn();
    const transport = createLiveConversationTransport({
      request: jest.fn(),
      accessToken: 'access-token',
      coupleId: 'couple-1',
      apiBaseUrl: 'https://api.example.com',
      reconnectDelayMs: 500,
      socketFactory,
    });

    const unsubscribe = transport.subscribe({
      onMessage,
      onRead,
      onConnected,
      onDisconnected,
    });

    expect(socketFactory).toHaveBeenCalledWith(
      'wss://api.example.com/api/v1/messages/live/couple-1',
      undefined,
      { headers: { Authorization: 'Bearer access-token' } },
    );
    sockets[0].emit('open');
    expect(onConnected).toHaveBeenCalledTimes(1);

    sockets[0].emit('message', {
      data: JSON.stringify({
        type: 'message.new',
        data: message('live-1', bobId, '实时消息'),
      }),
    });
    sockets[0].emit('message', {
      data: JSON.stringify({
        type: 'message.read',
        data: {
          message_id: 'mine-1',
          reader_id: bobId,
          read_at: '2026-11-15T10:01:00Z',
        },
      }),
    });
    expect(onMessage).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'live-1', content: '实时消息' }),
    );
    expect(onRead).toHaveBeenCalledWith(
      expect.objectContaining({ message_id: 'mine-1', reader_id: bobId }),
    );

    sockets[0].emit('close');
    expect(onDisconnected).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(500);
    expect(socketFactory).toHaveBeenCalledTimes(2);

    unsubscribe();
    sockets[1].emit('close');
    jest.advanceTimersByTime(500);
    expect(socketFactory).toHaveBeenCalledTimes(2);
  });

  it('sends heartbeat pings, closes dead sockets on pong timeout, and backs off exponentially', () => {
    jest.useFakeTimers();
    const sentFrames: string[] = [];
    class HeartbeatSocket extends FakeSocket {
      send(data: string) {
        sentFrames.push(data);
      }
    }
    const sockets: HeartbeatSocket[] = [];
    const socketFactory = jest.fn(() => {
      const socket = new HeartbeatSocket();
      sockets.push(socket);
      return socket as unknown as WebSocket;
    });
    const transport = createLiveConversationTransport({
      request: jest.fn(),
      accessToken: 'access-token',
      coupleId: 'couple-1',
      reconnectDelayMs: 500,
      maxReconnectDelayMs: 4000,
      heartbeatIntervalMs: 1000,
      pongTimeoutMs: 300,
      socketFactory,
    });

    const unsubscribe = transport.subscribe({
      onMessage: jest.fn(),
      onRead: jest.fn(),
    });

    sockets[0].emit('open');
    jest.advanceTimersByTime(1000);
    expect(sentFrames).toEqual(['ping']);

    // Responding with pong keeps socket alive
    sockets[0].emit('message', { data: JSON.stringify({ type: 'pong' }) });
    jest.advanceTimersByTime(350);
    expect(sockets[0].closed).toBe(false);

    // Missing pong closes dead socket and triggers backoff reconnect (500ms, then 1000ms)
    jest.advanceTimersByTime(650);
    expect(sentFrames).toEqual(['ping', 'ping']);
    jest.advanceTimersByTime(300);
    expect(sockets[0].closed).toBe(true);
    sockets[0].emit('close');
    jest.advanceTimersByTime(500);
    expect(socketFactory).toHaveBeenCalledTimes(2);

    sockets[1].emit('close');
    jest.advanceTimersByTime(999);
    expect(socketFactory).toHaveBeenCalledTimes(2);
    jest.advanceTimersByTime(1);
    expect(socketFactory).toHaveBeenCalledTimes(3);

    unsubscribe();
  });

  it('connects in a web browser using token subprotocols', () => {
    const socketFactory = jest.fn(() => new FakeSocket() as unknown as WebSocket);
    const transport = createLiveConversationTransport({
      request: jest.fn(),
      accessToken: 'web-access-token',
      coupleId: 'couple-1',
      apiBaseUrl: 'http://127.0.0.1:8000',
      platform: 'web',
      socketFactory,
    });

    transport.subscribe({
      onMessage: jest.fn(),
      onRead: jest.fn(),
    });

    expect(socketFactory).toHaveBeenCalledWith(
      'ws://127.0.0.1:8000/api/v1/messages/live/couple-1',
      ['timemate', 'access-token.web-access-token'],
      undefined,
    );
  });
});

describe('live transport error/close 同步重入（CI RangeError 同类）', () => {
  it('error 后 close 同步再派发 error 不递归，onDisconnected 只一次且仍重连', () => {
    jest.useFakeTimers();
    class SyncErrorSocket extends FakeSocket {
      closeCalls = 0;
      close() {
        this.closeCalls += 1;
        if (this.closeCalls > 100) return;
        this.emit('error');
        this.emit('close');
      }
    }
    const sockets: SyncErrorSocket[] = [];
    const socketFactory = jest.fn(() => {
      const socket = new SyncErrorSocket();
      sockets.push(socket);
      return socket as unknown as WebSocket;
    });
    const onDisconnected = jest.fn();
    const transport = createLiveConversationTransport({
      request: jest.fn(),
      accessToken: 'access-token',
      coupleId: 'couple-1',
      reconnectDelayMs: 500,
      socketFactory,
    });
    const unsubscribe = transport.subscribe({
      onMessage: jest.fn(),
      onRead: jest.fn(),
      onDisconnected,
    });
    sockets[0].emit('error');
    expect(sockets[0].closeCalls).toBe(1);
    expect(onDisconnected).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(500);
    expect(socketFactory).toHaveBeenCalledTimes(2);
    unsubscribe();
  });
});
