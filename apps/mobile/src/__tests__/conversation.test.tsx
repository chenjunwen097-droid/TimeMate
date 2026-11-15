import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ConversationScreen } from '@/app/conversation';
import {
  ConversationTransport,
  MessageEventHandlers,
  MessagePage,
  RealtimeMessage,
  RealtimeMessageRead,
} from '@/messages/transport';
import { PrototypeProvider } from '@/prototype/PrototypeContext';

jest.mock('expo-router', () => ({
  router: {
    back: jest.fn(),
    push: jest.fn(),
    replace: jest.fn(),
  },
}));

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

const aliceId = 'user-alice';
const bobId = 'user-bob';

function message(
  id: string,
  senderId: string,
  content: string,
  createdAt = '2026-11-15T10:00:00Z',
): RealtimeMessage {
  return {
    id,
    couple_id: 'couple-1',
    sender_id: senderId,
    content,
    message_type: 'text',
    created_at: createdAt,
  };
}

function createTransport(
  overrides: Partial<ConversationTransport> = {},
): ConversationTransport {
  return {
    loadPage: jest.fn(async (): Promise<MessagePage> => ({ items: [], next_cursor: null })),
    sendMessage: jest.fn(async (content: string) =>
      message('server-message', aliceId, content),
    ),
    markRead: jest.fn(async (messageId: string): Promise<RealtimeMessageRead> => ({
      message_id: messageId,
      reader_id: aliceId,
      read_at: '2026-11-15T10:01:00Z',
    })),
    subscribe: jest.fn((_handlers: MessageEventHandlers) => jest.fn()),
    ...overrides,
  };
}

async function renderConversation(transport: ConversationTransport) {
  return await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <PrototypeProvider>
        <ConversationScreen
          transport={transport}
          currentUserId={aliceId}
          partnerName="林屿"
        />
      </PrototypeProvider>
    </SafeAreaProvider>,
  );
}

describe('Couple Conversation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('loads authoritative messages instead of fixture history', async () => {
    const loadPage = jest.fn(async (): Promise<MessagePage> => ({
      items: [
        message('m-1', bobId, '今天开会有点久。', '2026-11-15T10:00:00Z'),
        message('m-2', aliceId, '辛苦啦，我等你。', '2026-11-15T10:01:00Z'),
      ],
      next_cursor: null,
    }));
    const screen = await renderConversation(createTransport({ loadPage }));

    expect(await screen.findByText('今天开会有点久。')).toBeTruthy();
    expect(screen.getByText('辛苦啦，我等你。')).toBeTruthy();
    expect(screen.queryByText('吃过了。今天有点累，但看到你回我就好多了。')).toBeNull();
  });

  it('keeps a failed message visible and retries with the same idempotency key', async () => {
    const sendMessage = jest
      .fn()
      .mockRejectedValueOnce(new Error('network unavailable'))
      .mockResolvedValueOnce(
        message('server-retried', aliceId, '这次应该发出去。'),
      );
    const screen = await renderConversation(createTransport({ sendMessage }));

    await fireEvent.changeText(
      screen.getByLabelText('消息输入框'),
      '这次应该发出去。',
    );
    await fireEvent.press(screen.getByLabelText('发送消息'));

    expect(await screen.findByText('这次应该发出去。')).toBeTruthy();
    expect(await screen.findByLabelText('重试发送')).toBeTruthy();
    expect(screen.queryByText('已发送')).toBeNull();

    await fireEvent.press(screen.getByLabelText('重试发送'));

    await waitFor(() => expect(screen.getByText('已发送')).toBeTruthy());
    expect(sendMessage).toHaveBeenCalledTimes(2);
    expect(sendMessage.mock.calls[0][0]).toBe('这次应该发出去。');
    expect(sendMessage.mock.calls[1][0]).toBe('这次应该发出去。');
    expect(sendMessage.mock.calls[1][1]).toBe(sendMessage.mock.calls[0][1]);
    expect(screen.getAllByText('这次应该发出去。')).toHaveLength(1);
  });

  it('merges live messages by server id and reflects partner read events', async () => {
    const initial = message(
      'mine-1',
      aliceId,
      '我已经发出这一条了。',
      '2026-11-15T09:58:00Z',
    );
    const live = message(
      'partner-live',
      bobId,
      '刚刚收到你的消息。',
      '2026-11-15T10:02:00Z',
    );
    let handlers: MessageEventHandlers | null = null;
    const loadPage = jest
      .fn()
      .mockResolvedValueOnce({ items: [initial], next_cursor: null })
      .mockResolvedValue({ items: [initial, live], next_cursor: null });
    const subscribe = jest.fn((nextHandlers: MessageEventHandlers) => {
      handlers = nextHandlers;
      return jest.fn();
    });
    const screen = await renderConversation(createTransport({ loadPage, subscribe }));

    expect(await screen.findByText('我已经发出这一条了。')).toBeTruthy();
    expect(screen.getByText('已发送')).toBeTruthy();
    await waitFor(() => expect(handlers).not.toBeNull());

    await act(async () => {
      handlers?.onMessage(live);
    });
    expect(screen.getByText('刚刚收到你的消息。')).toBeTruthy();

    await act(async () => {
      handlers?.onConnected?.();
    });
    await waitFor(() => expect(loadPage).toHaveBeenCalledTimes(2));
    expect(screen.getAllByText('刚刚收到你的消息。')).toHaveLength(1);

    await act(async () => {
      handlers?.onRead({
        message_id: initial.id,
        reader_id: bobId,
        read_at: '2026-11-15T10:03:00Z',
      });
    });
    expect(screen.getByText('已读')).toBeTruthy();
    expect(screen.queryByText('已发送')).toBeNull();
  });

  it('loads older pages with the server cursor', async () => {
    const older = message(
      'older-1',
      bobId,
      '这是更早的一页。',
      '2026-11-15T09:00:00Z',
    );
    const latest = message(
      'latest-1',
      aliceId,
      '这是最新的一页。',
      '2026-11-15T10:00:00Z',
    );
    const loadPage = jest
      .fn()
      .mockResolvedValueOnce({ items: [latest], next_cursor: older.id })
      .mockResolvedValueOnce({ items: [older], next_cursor: null });
    const screen = await renderConversation(createTransport({ loadPage }));

    expect(await screen.findByText('这是最新的一页。')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('加载更早消息'));

    expect(await screen.findByText('这是更早的一页。')).toBeTruthy();
    expect(loadPage).toHaveBeenLastCalledWith(older.id);
  });

  it('preserves unsent composer text after navigating away and back', async () => {
    function DraftHarness() {
      const [showConversation, setShowConversation] = useState(true);
      const transport = createTransport();
      return (
        <>
          {showConversation ? (
            <ConversationScreen
              transport={transport}
              currentUserId={aliceId}
              partnerName="林屿"
            />
          ) : (
            <Text>另一个页面</Text>
          )}
          <Pressable
            accessibilityLabel="切换页面"
            accessibilityRole="button"
            onPress={() => setShowConversation((current) => !current)}
          >
            <Text>切换页面</Text>
          </Pressable>
        </>
      );
    }

    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <PrototypeProvider>
          <DraftHarness />
        </PrototypeProvider>
      </SafeAreaProvider>,
    );
    await fireEvent.changeText(
      screen.getByLabelText('消息输入框'),
      '这段还没有准备好发送。',
    );

    await fireEvent.press(screen.getByLabelText('切换页面'));
    expect(screen.getByText('另一个页面')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('切换页面'));

    expect(screen.getByLabelText('消息输入框').props.value).toBe(
      '这段还没有准备好发送。',
    );
  });

  it('opens Private Vent from the composer plus menu', async () => {
    const screen = await renderConversation(createTransport());
    await fireEvent.press(screen.getByLabelText('更多操作'));

    expect(await screen.findByText('Private Vent')).toBeTruthy();
    await fireEvent.press(screen.getByText('Private Vent'));

    expect(router.push).toHaveBeenCalledWith('/private-vent');
  });
});
