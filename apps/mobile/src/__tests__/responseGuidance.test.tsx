import { fireEvent, render, waitFor } from '@testing-library/react-native';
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

function createGuidanceTransport() {
  return {
    generate: jest.fn(async (messageId: string) => ({
      source_message_id: messageId,
      guidance: {
        empathy: '听起来今天真的挺累的。谢谢你愿意告诉我。',
        listening: '你现在更希望我先听你说，还是先给你一点空间？',
        action: '晚一点方便的时候再聊，我们可以按你的节奏来。',
      },
      context: {
        observations: ['对方明确说今天很累。'],
        guesses: ['我不确定对方现在更想独处还是被陪伴。'],
      },
    })),
    check: jest.fn(async (_messageId: string, _draft: string) => ({
      emotion_acknowledged: true,
      facts_and_guesses_distinguished: true,
      clear_next_step: true,
    })),
  };
}

async function renderConversation(
  conversationTransport: ConversationTransport,
  guidanceTransport: ReturnType<typeof createGuidanceTransport>,
) {
  return await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <PrototypeProvider>
        <ConversationScreen
          transport={conversationTransport}
          guidanceTransport={guidanceTransport}
          currentUserId={aliceId}
          partnerName="林屿"
        />
      </PrototypeProvider>
    </SafeAreaProvider>,
  );
}

describe('Response Guidance in PrivateVentScreen modal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('opens Ask MaMai from a received message and shows two private response drafts', async () => {
    const source = message('partner-1', bobId, '今天真的有点累，晚一点再聊。');
    const conversationTransport = createConversationTransport([source]);
    const guidanceTransport = createGuidanceTransport();
    const screen = await renderConversation(
      conversationTransport,
      guidanceTransport,
    );

    await fireEvent(screen.getByText(source.content), 'longPress');
    expect(screen.queryByText('这条消息对你意味着什么？')).toBeNull();
    expect(await screen.findByText('请麦麦帮我回应')).toBeTruthy();
    await fireEvent.press(screen.getByText('请麦麦帮我回应'));

    expect(await screen.findByText(`针对 TA 的这句：${source.content}`)).toBeTruthy();
    await fireEvent.changeText(
      screen.getByLabelText('Private Vent 输入'),
      '其实我也有点委屈，但想温柔回复',
    );
    await fireEvent.press(screen.getByText('帮我理一理'));

    await waitFor(() =>
      expect(guidanceTransport.generate).toHaveBeenCalledWith(source.id),
    );
    expect(await screen.findByText('只说心情')).toBeTruthy();
    expect(screen.getByText('说需要')).toBeTruthy();
    expect(screen.queryByText('说完整')).toBeNull();
    expect(
      screen.getByLabelText('编辑表达草稿：只说心情').props.value,
    ).toBe('听起来今天真的挺累的。谢谢你愿意告诉我。');
    expect(
      screen.getByLabelText('编辑表达草稿：说需要').props.value,
    ).toBe('晚一点方便的时候再聊，我们可以按你的节奏来。');
    expect(conversationTransport.sendMessage).not.toHaveBeenCalled();
  });

  it('keeps edits local and sends only through the explicit ordinary message path', async () => {
    const source = message('partner-2', bobId, '今天有点累，晚一点再聊。');
    const conversationTransport = createConversationTransport([source]);
    const guidanceTransport = createGuidanceTransport();
    const screen = await renderConversation(
      conversationTransport,
      guidanceTransport,
    );

    await fireEvent(screen.getByText(source.content), 'longPress');
    await fireEvent.press(await screen.findByText('请麦麦帮我回应'));
    await fireEvent.changeText(
      screen.getByLabelText('Private Vent 输入'),
      '想让他早点休息',
    );
    await fireEvent.press(screen.getByText('帮我理一理'));
    await screen.findByLabelText('编辑表达草稿：只说心情');

    const editedDraft =
      '听起来你今天真的很累。晚一点方便时再和我聊聊好吗？';
    await fireEvent.changeText(
      screen.getByLabelText('编辑表达草稿：只说心情'),
      editedDraft,
    );
    expect(conversationTransport.sendMessage).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByLabelText('选择并填入：只说心情'));
    expect(screen.getByLabelText('消息输入框').props.value).toBe(editedDraft);
    expect(conversationTransport.sendMessage).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByLabelText('发送消息'));
    await waitFor(() =>
      expect(conversationTransport.sendMessage).toHaveBeenCalledWith(
        editedDraft,
        expect.any(String),
      ),
    );
    expect(guidanceTransport.generate).toHaveBeenCalledTimes(1);
  });

  it('retries a failed generation without creating a message', async () => {
    const source = message('partner-3', bobId, '我现在有点乱，晚点再说。');
    const conversationTransport = createConversationTransport([source]);
    const guidanceTransport = createGuidanceTransport();
    guidanceTransport.generate
      .mockRejectedValueOnce(new Error('network unavailable'))
      .mockResolvedValueOnce({
        source_message_id: source.id,
        guidance: {
          empathy: '听起来你现在有点乱，我先不追问。',
          listening: '你想先静一静，还是愿意说说发生了什么？',
          action: '等你准备好时告诉我，我们再继续。',
        },
        context: {
          observations: ['对方说现在有点乱。'],
          guesses: ['我不确定对方更想独处还是被陪伴。'],
        },
      });
    const screen = await renderConversation(
      conversationTransport,
      guidanceTransport,
    );

    await fireEvent(screen.getByText(source.content), 'longPress');
    await fireEvent.press(await screen.findByText('请麦麦帮我回应'));
    await fireEvent.changeText(
      screen.getByLabelText('Private Vent 输入'),
      '不知道该不该问',
    );
    await fireEvent.press(screen.getByText('帮我理一理'));

    expect(await screen.findByText('这次没有整理成功')).toBeTruthy();
    expect(conversationTransport.sendMessage).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByText('重新整理'));

    expect(await screen.findByText('只说心情')).toBeTruthy();
    expect(
      screen.getByLabelText('编辑表达草稿：只说心情').props.value,
    ).toBe('听起来你现在有点乱，我先不追问。');
    expect(guidanceTransport.generate).toHaveBeenCalledTimes(2);
    expect(conversationTransport.sendMessage).not.toHaveBeenCalled();
  });

  it('shows 2x3 popover without MaMai on own message and 4+2 popover on partner message', async () => {
    const mine = message('mine-1', aliceId, '这是我自己发的消息。');
    const partner = message('partner-4', bobId, '这是对方发的消息。');
    const conversationTransport = createConversationTransport([mine, partner]);
    const guidanceTransport = createGuidanceTransport();
    const screen = await renderConversation(
      conversationTransport,
      guidanceTransport,
    );

    await fireEvent(
      screen.getByLabelText(`我发送的消息：${mine.content}`),
      'longPress',
    );
    expect(await screen.findByText('编辑')).toBeTruthy();
    expect(screen.getByText('撤回')).toBeTruthy();
    expect(screen.getByText('复制')).toBeTruthy();
    expect(screen.queryByText('请麦麦帮我回应')).toBeNull();
    expect(screen.queryByText('跟麦麦聊这句')).toBeNull();
    expect(guidanceTransport.generate).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByLabelText('关闭消息操作浮层'));

    await fireEvent(
      screen.getByLabelText(`收到的消息：${partner.content}`),
      'longPress',
    );
    expect(await screen.findByText('请麦麦帮我回应')).toBeTruthy();
    expect(screen.getByText('跟麦麦聊这句')).toBeTruthy();
    expect(screen.getByText('复制')).toBeTruthy();
    expect(screen.queryByText('编辑')).toBeNull();
    expect(screen.queryByText('撤回')).toBeNull();
  });
});
