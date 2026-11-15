import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ConversationScreen } from '@/app/conversation';
import type {
  ConversationTransport,
  MessageEventHandlers,
  RealtimeMessage,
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
  feedbackState?: 'understood' | 'need_clarification' | 'need_more_time',
): RealtimeMessage {
  return {
    id,
    couple_id: 'couple-1',
    sender_id: senderId,
    content,
    message_type: 'text',
    created_at: '2026-11-15T10:00:00Z',
    understanding_feedback: feedbackState
      ? {
          message_id: id,
          receiver_id: senderId === aliceId ? bobId : aliceId,
          state: feedbackState,
          updated_at: '2026-11-15T10:01:00Z',
        }
      : null,
  } as RealtimeMessage;
}

function createConversationTransport(
  messages: RealtimeMessage[],
): ConversationTransport {
  return {
    loadPage: jest.fn(async () => ({ items: messages, next_cursor: null })),
    sendMessage: jest.fn(async (content: string) =>
      message('server-reply', aliceId, content),
    ),
    markRead: jest.fn(async (messageId: string) => ({
      message_id: messageId,
      reader_id: aliceId,
      read_at: '2026-11-15T10:01:00Z',
    })),
    subscribe: jest.fn((_handlers: MessageEventHandlers) => jest.fn()),
  };
}

function createFeedbackTransport() {
  return {
    set: jest.fn(async (messageId, state) => ({
      message_id: messageId,
      receiver_id: aliceId,
      state,
      updated_at: '2026-11-15T10:02:00Z',
    })),
    withdraw: jest.fn(async () => undefined),
  };
}

async function renderConversation(
  conversationTransport: ConversationTransport,
  feedbackTransport: ReturnType<typeof createFeedbackTransport>,
) {
  return await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <PrototypeProvider>
        <ConversationScreen
          transport={conversationTransport}
          feedbackTransport={feedbackTransport}
          currentUserId={aliceId}
          partnerName="林屿"
        />
      </PrototypeProvider>
    </SafeAreaProvider>,
  );
}

describe('Understanding Feedback', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('shows only the latest feedback label to the sender after reload', async () => {
    const sent = message(
      'mine-1',
      aliceId,
      '我想确认你有没有听懂。',
      'understood',
    );
    const conversationTransport = createConversationTransport([sent]);
    const feedbackTransport = createFeedbackTransport();
    const screen = await renderConversation(
      conversationTransport,
      feedbackTransport,
    );

    expect(await screen.findByText('对方已理解')).toBeTruthy();
    expect(screen.queryByText(/%|score|完成度/i)).toBeNull();
  });

  it('lets the receiver revise and withdraw without sending a message', async () => {
    const received = message(
      'partner-1',
      bobId,
      '我想确认你现在怎么理解这件事。',
      'need_more_time',
    );
    const conversationTransport = createConversationTransport([received]);
    const feedbackTransport = createFeedbackTransport();
    const screen = await renderConversation(
      conversationTransport,
      feedbackTransport,
    );

    expect(await screen.findByText('你需要时间')).toBeTruthy();
    await fireEvent(
      screen.getByLabelText(`收到的消息：${received.content}`),
      'longPress',
    );

    expect(await screen.findByText('我听懂了')).toBeTruthy();
    expect(screen.getByText('想再确认一下')).toBeTruthy();
    expect(screen.getByText('需要一点时间')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('理解反馈：我听懂了'));

    await waitFor(() =>
      expect(feedbackTransport.set).toHaveBeenCalledWith(
        received.id,
        'understood',
      ),
    );
    expect(await screen.findByText('你已理解')).toBeTruthy();
    expect(conversationTransport.sendMessage).not.toHaveBeenCalled();

    await fireEvent(
      screen.getByLabelText(`收到的消息：${received.content}`),
      'longPress',
    );
    await fireEvent.press(
      await screen.findByLabelText('撤回理解反馈'),
    );

    await waitFor(() =>
      expect(feedbackTransport.withdraw).toHaveBeenCalledWith(received.id),
    );
    expect(screen.queryByText('你已理解')).toBeNull();
    expect(conversationTransport.sendMessage).not.toHaveBeenCalled();
    expect(screen.queryByText(/%|score|完成度|逾期/)).toBeNull();
  });
});
