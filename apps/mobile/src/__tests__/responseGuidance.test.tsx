import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type {
  MaMaiEpisode,
  MaMaiNewTopicResponse,
  MaMaiSendResponse,
  MaMaiTransport,
} from '@/api/mamai';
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

const activeEpisode: MaMaiEpisode = {
  id: 'ep-rg-1',
  status: 'active',
  anchor_message_id: null,
  anchor_preview: null,
  summary: null,
  turn_count: 0,
  created_at: '2026-11-15T10:00:00Z',
  updated_at: '2026-11-15T10:00:00Z',
};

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

function createUnifiedMaMaiTransport(): MaMaiTransport {
  let turn = 0;
  return {
    loadHistory: jest.fn(async () => ({
      items: [],
      active_episode: activeEpisode,
      quick_prompts: ['给我一句不带刺的回复'],
    })),
    sendMessage: jest.fn(
      async (
        content: string,
        selectedMessageId?: string | null,
      ): Promise<MaMaiSendResponse> => {
        turn += 1;
        const isFirstTurn = turn === 1;
        return {
          user_message: {
            id: `u-${turn}`,
            episode_id: activeEpisode.id,
            role: 'user',
            content,
            anchor_message_id: selectedMessageId ?? null,
            anchor_preview: selectedMessageId ? '今天真的有点累，晚一点再聊。' : null,
            quick_prompts: [],
            created_at: '2026-11-15T10:02:00Z',
          },
          assistant_message: isFirstTurn
            ? {
                id: 'a-1',
                episode_id: activeEpisode.id,
                role: 'assistant',
                content: '先确认一下，你想怎么聊这句？',
                quick_prompts: [],
                questions: [
                  {
                    id: 'q-depth',
                    title: '你想让我怎么帮你回应？',
                    allow_multiple: false,
                    options: ['浅聊快回 · 直接给表达', '先不深聊，谢谢'],
                  },
                ],
                created_at: '2026-11-15T10:02:01Z',
              }
            : {
                id: 'a-2',
                episode_id: activeEpisode.id,
                role: 'assistant',
                content: '给你两版不带压力的表达对比：',
                quick_prompts: [],
                table: {
                  headers: ['版本', '重点', '适合场景'],
                  rows: [
                    ['温柔承接', '先回应对方累了', '对方刚下班'],
                    ['轻量约定', '留出休息后联系的窗口', '想保留联结感'],
                  ],
                },
                draft_cards: [
                  {
                    label: '温柔承接版',
                    text: '听起来你今天真的辛苦了，先好好休息，方便时再聊。',
                  },
                  {
                    label: '轻量约定版',
                    text: '抱抱你，今天先早点歇着，明晚有空再慢慢说。',
                  },
                ],
                created_at: '2026-11-15T10:03:01Z',
              },
          active_episode: { ...activeEpisode, turn_count: turn },
          quick_prompts: [],
        };
      },
    ),
    startNewTopic: jest.fn(async (): Promise<MaMaiNewTopicResponse> => ({
      active_episode: { ...activeEpisode, id: 'ep-rg-2' },
      divider_message: {
        id: 'div-1',
        episode_id: 'ep-rg-2',
        role: 'divider',
        content: '开始新话题',
        quick_prompts: [],
        created_at: '2026-11-15T10:04:00Z',
      },
      quick_prompts: [],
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

async function renderConversation(
  conversationTransport: ConversationTransport,
  mamaiTransport: MaMaiTransport,
) {
  return await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <PrototypeProvider>
        <ConversationScreen
          transport={conversationTransport}
          mamaiTransport={mamaiTransport}
          currentUserId={aliceId}
          partnerName="林屿"
        />
      </PrototypeProvider>
    </SafeAreaProvider>,
  );
}

describe('Unified Response Guidance in MaMaiSheet (merged 请麦麦帮我回应 -> 跟麦麦聊这句)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('routes partner long-press guidance through 跟麦麦聊这句 with rich questions, other option, comparison table, and manual send', async () => {
    const source = message('partner-1', bobId, '今天真的有点累，晚一点再聊。');
    const conversationTransport = createConversationTransport([source]);
    const mamaiTransport = createUnifiedMaMaiTransport();
    const screen = await renderConversation(
      conversationTransport,
      mamaiTransport,
    );

    await fireEvent(screen.getByText(source.content), 'longPress');
    expect(screen.queryByText('请麦麦帮我回应')).toBeNull();
    expect(await screen.findByText('跟麦麦聊这句')).toBeTruthy();
    await fireEvent.press(screen.getByText('跟麦麦聊这句'));

    expect(
      await screen.findByText(`围绕这句聊：${source.content}`),
    ).toBeTruthy();

    await fireEvent.changeText(
      screen.getByLabelText('跟麦麦说说'),
      '有点委屈，不确定该怎么回才好',
    );
    await fireEvent.press(screen.getByLabelText('发送给麦麦'));

    expect(await screen.findByText(/你想让我怎么帮你回应？/)).toBeTruthy();
    expect(screen.getByText('其他（自己描述）')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('其他选项：你想让我怎么帮你回应？'));
    await fireEvent.changeText(
      screen.getByLabelText('其他补充：你想让我怎么帮你回应？'),
      '希望语气柔和一点，不要显得在催他',
    );
    await fireEvent.press(screen.getByLabelText('发送回答给麦麦'));

    await waitFor(() =>
      expect(mamaiTransport.sendMessage).toHaveBeenCalledTimes(2),
    );
    expect(await screen.findByLabelText('麦麦对比表格')).toBeTruthy();
    expect(screen.getByText('温柔承接')).toBeTruthy();
    expect(
      screen.getByText(/听起来你今天真的辛苦了，先好好休息，方便时再聊。/),
    ).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('填入聊天输入框'));
    expect(screen.getByLabelText('消息输入框').props.value).toBe(
      '听起来你今天真的辛苦了，先好好休息，方便时再聊。',
    );
    expect(conversationTransport.sendMessage).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByLabelText('发送消息'));
    await waitFor(() =>
      expect(conversationTransport.sendMessage).toHaveBeenCalledWith(
        '听起来你今天真的辛苦了，先好好休息，方便时再聊。',
        expect.any(String),
      ),
    );
  });

  it('shows 2x3 popover without MaMai on own message and unified 跟麦麦聊这句 on partner message', async () => {
    const mine = message('mine-1', aliceId, '这是我自己发的消息。');
    const partner = message('partner-4', bobId, '这是对方发的消息。');
    const conversationTransport = createConversationTransport([mine, partner]);
    const mamaiTransport = createUnifiedMaMaiTransport();
    const screen = await renderConversation(
      conversationTransport,
      mamaiTransport,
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

    await fireEvent.press(screen.getByLabelText('关闭消息操作浮层'));

    await fireEvent(
      screen.getByLabelText(`收到的消息：${partner.content}`),
      'longPress',
    );
    expect(await screen.findByText('跟麦麦聊这句')).toBeTruthy();
    expect(screen.queryByText('请麦麦帮我回应')).toBeNull();
    expect(screen.getByText('复制')).toBeTruthy();
    expect(screen.queryByText('编辑')).toBeNull();
    expect(screen.queryByText('撤回')).toBeNull();
  });
});
