import { fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ConversationScreen } from '@/messages/ConversationScreen';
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

async function renderConversation(conversationTransport: ConversationTransport) {
  return await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <PrototypeProvider>
        <ConversationScreen
          transport={conversationTransport}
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

  it('does not show a feedback label to the sender', async () => {
    const sent = message(
      'mine-1',
      aliceId,
      '我想确认你有没有听懂。',
      'understood',
    );
    const conversationTransport = createConversationTransport([sent]);
    const screen = await renderConversation(conversationTransport);

    expect(await screen.findByText('我想确认你有没有听懂。')).toBeTruthy();
    expect(screen.queryByText('对方已理解')).toBeNull();
  });

  it('does not expose feedback actions on a received message', async () => {
    const received = message(
      'partner-1',
      bobId,
      '我想确认你现在怎么理解这件事。',
      'need_more_time',
    );
    const conversationTransport = createConversationTransport([received]);
    const screen = await renderConversation(conversationTransport);

    expect(await screen.findByText('我想确认你现在怎么理解这件事。')).toBeTruthy();
    await fireEvent(
      screen.getByLabelText(`收到的消息：${received.content}`),
      'longPress',
    );

    expect(await screen.findByText('跟麦麦聊这句')).toBeTruthy();
    expect(screen.queryByText('请麦麦帮我回应')).toBeNull();
    expect(screen.queryByText('我听懂了')).toBeNull();
    expect(screen.queryByText('想再确认一下')).toBeNull();
    expect(screen.queryByText('需要一点时间')).toBeNull();
    expect(screen.queryByLabelText('撤回理解反馈')).toBeNull();
    expect(screen.queryByText('你已理解')).toBeNull();
  });
});
