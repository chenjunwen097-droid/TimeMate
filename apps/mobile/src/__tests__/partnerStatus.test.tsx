import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ConversationScreen } from '@/messages/ConversationScreen';
import type {
  ConversationTransport,
  MessageEventHandlers,
  RealtimeMessage,
} from '@/messages/transport';
import { PrototypeProvider } from '@/prototype/PrototypeContext';
import type {
  PartnerStatusCollection,
  PartnerStatusKind,
} from '@/status/types';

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
const now = new Date('2026-11-15T10:00:00+08:00');

function message(id: string, senderId: string, content: string): RealtimeMessage {
  return {
    id,
    couple_id: 'couple-1',
    sender_id: senderId,
    content,
    message_type: 'text',
    created_at: now.toISOString(),
  };
}

function createConversationTransport(): ConversationTransport {
  return {
    loadPage: jest.fn(async () => ({
      items: [message('partner-1', bobId, '今天晚一点再聊。')],
      next_cursor: null,
    })),
    sendMessage: jest.fn(async (content: string) =>
      message('server-reply', aliceId, content),
    ),
    markRead: jest.fn(async (messageId: string) => ({
      message_id: messageId,
      reader_id: aliceId,
      read_at: now.toISOString(),
    })),
    subscribe: jest.fn((_handlers: MessageEventHandlers) => jest.fn()),
  };
}

function createStatusTransport() {
  return {
    load: jest.fn(async (): Promise<PartnerStatusCollection> => ({
      mine: null,
      partner: {
        user_id: bobId,
        kind: 'available',
        created_at: '2026-11-15T10:00:00+08:00',
        expires_at: '2026-11-15T18:00:00+08:00',
      },
    })),
    set: jest.fn(async (kind: PartnerStatusKind, expiresAt?: string) => ({
      user_id: aliceId,
      kind,
      created_at: now.toISOString(),
      expires_at: expiresAt ?? '2026-11-15T18:00:00+08:00',
    })),
    clear: jest.fn(async () => undefined),
  };
}

async function renderConversation(
  conversationTransport: ConversationTransport,
  statusTransport: ReturnType<typeof createStatusTransport>,
  statusRefreshMs = 30_000,
) {
  return await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <PrototypeProvider>
        <ConversationScreen
          transport={conversationTransport}
          statusTransport={statusTransport}
          currentUserId={aliceId}
          partnerName="林屿"
          now={() => now}
          statusRefreshMs={statusRefreshMs}
        />
      </PrototypeProvider>
    </SafeAreaProvider>,
  );
}

describe('Partner Communication Status', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('loads the partner status and displays its exact local expiry time', async () => {
    const conversationTransport = createConversationTransport();
    const statusTransport = createStatusTransport();
    const screen = await renderConversation(
      conversationTransport,
      statusTransport,
    );

    await waitFor(() => expect(statusTransport.load).toHaveBeenCalledTimes(1));
    expect(
      await screen.findByText(
        '林屿：现在可以聊 · 11月15日 18:00 结束',
      ),
    ).toBeTruthy();
    expect(conversationTransport.sendMessage).not.toHaveBeenCalled();
  });

  it('sets a default status through REST without creating a message', async () => {
    const conversationTransport = createConversationTransport();
    const statusTransport = createStatusTransport();
    const screen = await renderConversation(
      conversationTransport,
      statusTransport,
    );

    await fireEvent.press(await screen.findByText('调整'));
    await fireEvent.press(await screen.findByText('现在可以聊'));

    await waitFor(() =>
      expect(statusTransport.set).toHaveBeenCalledWith('available', undefined),
    );
    expect(conversationTransport.sendMessage).not.toHaveBeenCalled();
    expect(
      await screen.findByText('你：现在可以聊 · 11月15日 18:00 结束'),
    ).toBeTruthy();
  });

  it('requires an explicit future time for reply-by and sends the exact timestamp', async () => {
    const conversationTransport = createConversationTransport();
    const statusTransport = createStatusTransport();
    const screen = await renderConversation(
      conversationTransport,
      statusTransport,
    );

    await fireEvent.press(await screen.findByText('调整'));
    await fireEvent.press(await screen.findByText('会在指定时间回复'));
    expect(await screen.findByText('选择回复时间')).toBeTruthy();
    await fireEvent.press(screen.getByText('1 小时后'));

    const oneHourLater = new Date(now.getTime() + 60 * 60 * 1000).toISOString();
    await waitFor(() =>
      expect(statusTransport.set).toHaveBeenCalledWith(
        'reply_by',
        oneHourLater,
      ),
    );
    expect(conversationTransport.sendMessage).not.toHaveBeenCalled();
  });

  it('extends and clears the owner status without changing statuses on the server implicitly', async () => {
    const conversationTransport = createConversationTransport();
    const statusTransport = createStatusTransport();
    statusTransport.load.mockResolvedValueOnce({
      mine: {
        user_id: aliceId,
        kind: 'cool_down',
        created_at: '2026-11-15T10:00:00+08:00',
        expires_at: '2026-11-15T18:00:00+08:00',
      },
      partner: null,
    });
    const screen = await renderConversation(
      conversationTransport,
      statusTransport,
    );

    await fireEvent.press(await screen.findByText('调整'));
    await fireEvent.press(await screen.findByText('延长到 8 小时后'));

    await waitFor(() =>
      expect(statusTransport.set).toHaveBeenCalledWith(
        'cool_down',
        '2026-11-15T10:00:00.000Z',
      ),
    );

    await fireEvent.press(screen.getByText('调整'));
    await fireEvent.press(await screen.findByText('清除当前状态'));
    await waitFor(() => expect(statusTransport.clear).toHaveBeenCalledTimes(1));
    expect(conversationTransport.sendMessage).not.toHaveBeenCalled();
  });

  it('hides expired statuses without overdue or reminder copy', async () => {
    const conversationTransport = createConversationTransport();
    const statusTransport = createStatusTransport();
    statusTransport.load.mockResolvedValueOnce({
      mine: null,
      partner: {
        user_id: bobId,
        kind: 'unavailable',
        created_at: '2026-11-15T01:00:00+08:00',
        expires_at: '2026-11-15T09:00:00+08:00',
      },
    });
    const screen = await renderConversation(
      conversationTransport,
      statusTransport,
    );

    expect(await screen.findByText('当前没有设置沟通状态')).toBeTruthy();
    expect(screen.queryByText(/逾期|提醒|未回复/)).toBeNull();
    expect(conversationTransport.sendMessage).not.toHaveBeenCalled();
  });

  it('refreshes the exact timestamp so an expired status disappears automatically', async () => {
    let currentNow = new Date('2026-11-15T10:00:00+08:00');
    const conversationTransport = createConversationTransport();
    const statusTransport = createStatusTransport();
    statusTransport.load.mockResolvedValueOnce({
      mine: null,
      partner: {
        user_id: bobId,
        kind: 'available',
        created_at: currentNow.toISOString(),
        expires_at: new Date(currentNow.getTime() + 500).toISOString(),
      },
    });
    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <PrototypeProvider>
          <ConversationScreen
            transport={conversationTransport}
            statusTransport={statusTransport}
            currentUserId={aliceId}
            partnerName="林屿"
            now={() => currentNow}
            statusRefreshMs={20}
          />
        </PrototypeProvider>
      </SafeAreaProvider>,
    );

    expect(
      await screen.findByText('林屿：现在可以聊 · 11月15日 10:00 结束'),
    ).toBeTruthy();
    currentNow = new Date(currentNow.getTime() + 2000);

    await waitFor(
      () => expect(screen.getByText('当前没有设置沟通状态')).toBeTruthy(),
      { timeout: 1000 },
    );
    expect(screen.queryByText(/逾期|提醒|未回复/)).toBeNull();
  });
});
