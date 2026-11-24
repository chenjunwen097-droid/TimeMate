import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { FlatList } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type {
  MaMaiEpisode,
  MaMaiNewTopicResponse,
  MaMaiSendResponse,
  MaMaiTransport,
} from '@/api/mamai';
import { ConversationScreen } from '@/messages/ConversationScreen';
import type { ConversationTransport, MessageEventHandlers, RealtimeMessage } from '@/messages/transport';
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

const activeEpisode: MaMaiEpisode = {
  id: 'ep-1',
  status: 'active',
  anchor_message_id: null,
  anchor_preview: null,
  summary: null,
  turn_count: 0,
  created_at: '2026-11-22T00:00:00Z',
  updated_at: '2026-11-22T00:00:00Z',
};

function message(id: string, senderId: string, content: string): RealtimeMessage {
  return {
    id,
    couple_id: 'couple-1',
    sender_id: senderId,
    content,
    message_type: 'text',
    created_at: '2026-11-22T00:00:00Z',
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
      read_at: '2026-11-22T00:01:00Z',
    })),
    subscribe: jest.fn((_handlers: MessageEventHandlers) => jest.fn()),
  };
}

function createMaMaiMockTransport(): MaMaiTransport {
  return {
    loadHistory: jest.fn(async () => ({
      items: [],
      active_episode: activeEpisode,
      quick_prompts: [
        '刚聊得有点卡，帮我理一理',
        '有句话不知道怎么跟 TA 开口',
        '只是想找你聊聊今天的心情',
      ],
    })),
    sendMessage: jest.fn(
      async (
        content: string,
        selectedMessageId?: string | null,
      ): Promise<MaMaiSendResponse> => ({
        user_message: {
          id: 'mm-u-1',
          episode_id: 'ep-1',
          role: 'user',
          content,
          anchor_message_id: selectedMessageId ?? null,
          anchor_preview: selectedMessageId ? '今天先不聊了吧' : null,
          quick_prompts: [],
          created_at: '2026-11-22T00:02:00Z',
        },
        assistant_message: {
          id: 'mm-a-1',
          episode_id: 'ep-1',
          role: 'assistant',
          content: '先稳住情绪，可以试试温和确认：「晚点方便的时候再聊聊好吗？」',
          suggested_draft: '晚点方便的时候再聊聊好吗？',
          quick_prompts: ['帮我听出 TA 可能的需要'],
          skill_used: 'mamai-chat',
          created_at: '2026-11-22T00:02:01Z',
        },
        active_episode: { ...activeEpisode, turn_count: 1 },
        quick_prompts: ['帮我听出 TA 可能的需要'],
      }),
    ),
    startNewTopic: jest.fn(async (): Promise<MaMaiNewTopicResponse> => ({
      active_episode: { ...activeEpisode, id: 'ep-2', turn_count: 0 },
      divider_message: {
        id: 'mm-div-1',
        episode_id: 'ep-2',
        role: 'divider',
        content: '开始新话题',
        quick_prompts: [],
        created_at: '2026-11-22T00:03:00Z',
      },
      quick_prompts: [
        '刚聊得有点卡，帮我理一理',
        '有句话不知道怎么跟 TA 开口',
        '只是想找你聊聊今天的心情',
      ],
    })),
    listMemories: jest.fn(async () => ({ items: [] })),
    getMonitoringConsent: jest.fn(async () => ({
      own_consent: false,
      partner_consent: false,
      monitoring_active: false,
      active_since: null,
      status_message: '需双方开启后才会在对话出现摩擦时轻声提醒。',
    })),
  };
}

describe('Suspended MaMaiSheet in ConversationScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('opens from top-right MaMai icon, sends messages, and starts a new topic without deleting history', async () => {
    const convTransport = createConversationTransport([
      message('msg-1', bobId, '今晚先忙了'),
    ]);
    const mamaiTransport = createMaMaiMockTransport();

    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <PrototypeProvider>
          <ConversationScreen
            transport={convTransport}
            mamaiTransport={mamaiTransport}
            currentUserId={aliceId}
            partnerName="林屿"
          />
        </PrototypeProvider>
      </SafeAreaProvider>,
    );

    await fireEvent.press(screen.getByLabelText('打开麦麦'));
    expect(await screen.findByText('只对你自己可见 · 不会替你发给林屿')).toBeTruthy();

    await fireEvent.changeText(
      screen.getByLabelText('跟麦麦说说'),
      '我不知道怎么开口',
    );
    await fireEvent.press(screen.getByLabelText('发送给麦麦'));

    expect(
      await screen.findByText('参考表达：「晚点方便的时候再聊聊好吗？」'),
    ).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('开始新话题'));
    expect(await screen.findByText('开始新话题')).toBeTruthy();
    expect(screen.getByText('我不知道怎么开口')).toBeTruthy();
  });

  it('anchors a partner message from long-press, fills composer without sending, and supports inline private reflection', async () => {
    const partnerMessage = message('msg-2', bobId, '今天先不聊了吧');
    const convTransport = createConversationTransport([partnerMessage]);
    const mamaiTransport = createMaMaiMockTransport();

    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <PrototypeProvider>
          <ConversationScreen
            transport={convTransport}
            mamaiTransport={mamaiTransport}
            currentUserId={aliceId}
            partnerName="林屿"
          />
        </PrototypeProvider>
      </SafeAreaProvider>,
    );

    const bubble = await screen.findByText('今天先不聊了吧');
    await fireEvent(bubble, 'longPress');
    await fireEvent.press(await screen.findByText('跟麦麦聊这句'));

    expect(
      await screen.findByText('围绕这句聊：今天先不聊了吧'),
    ).toBeTruthy();
    await fireEvent.press(screen.getByText('给我一句不带刺的回复'));

    await waitFor(() =>
      expect(mamaiTransport.sendMessage).toHaveBeenCalledWith(
        '给我一句不带刺的回复',
        'msg-2',
      ),
    );

    await fireEvent.press(await screen.findByLabelText('填入聊天输入框'));
    expect(screen.getByLabelText('消息输入框').props.value).toBe(
      '晚点方便的时候再聊聊好吗？',
    );
    expect(convTransport.sendMessage).not.toHaveBeenCalled();

    // Open again and verify removed 私密梳理 tab is absent and 偏好 panel works cleanly
    await fireEvent.press(screen.getByLabelText('打开麦麦'));
    expect(screen.queryByText('私密梳理')).toBeNull();
    await fireEvent.press(await screen.findByLabelText('偏好设置'));
    expect(await screen.findByText('麦麦沟通守护')).toBeTruthy();
    expect(convTransport.sendMessage).not.toHaveBeenCalled();
  });

  it('automatically scrolls to the latest history message when opening MaMaiSheet from conversation', async () => {
    const scrollToOffsetSpy = jest.spyOn(FlatList.prototype, 'scrollToOffset');
    const convTransport = createConversationTransport([
      message('msg-3', bobId, '今晚一起吃饭吗'),
    ]);
    const mamaiTransport = createMaMaiMockTransport();
    (mamaiTransport.loadHistory as jest.Mock).mockResolvedValueOnce({
      items: [
        {
          id: 'hist-1',
          episode_id: 'ep-1',
          role: 'user',
          content: '之前聊过的话题',
          quick_prompts: [],
          created_at: '2026-11-22T00:00:00Z',
        },
        {
          id: 'hist-2',
          episode_id: 'ep-1',
          role: 'assistant',
          content: '这是麦麦最新的一条回应消息',
          quick_prompts: [],
          created_at: '2026-11-22T00:00:05Z',
        },
      ],
      active_episode: activeEpisode,
      quick_prompts: [],
    });

    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <PrototypeProvider>
          <ConversationScreen
            transport={convTransport}
            mamaiTransport={mamaiTransport}
            currentUserId={aliceId}
            partnerName="林屿"
          />
        </PrototypeProvider>
      </SafeAreaProvider>,
    );

    scrollToOffsetSpy.mockClear();
    await fireEvent.press(screen.getByLabelText('打开麦麦'));
    expect(await screen.findByText('这是麦麦最新的一条回应消息')).toBeTruthy();
    expect(screen.getByTestId('mamai-sheet-list').props.inverted).toBe(true);
    await waitFor(() =>
      expect(scrollToOffsetSpy).toHaveBeenCalledWith({
        offset: 0,
        animated: false,
      }),
    );
    scrollToOffsetSpy.mockRestore();
  });
});
