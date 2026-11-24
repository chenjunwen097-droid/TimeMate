import { fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import {
  formatChatTime,
  formatLatestMessagePreview,
  MessagesScreenView,
} from '@/app/(tabs)/messages';

jest.mock('expo-router', () => ({
  router: {
    back: jest.fn(),
    push: jest.fn(),
    replace: jest.fn(),
  },
  useFocusEffect: jest.fn(),
}));

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

describe('Chat list', () => {
  it('formats recent chat times like a chat application', () => {
    const now = new Date('2026-11-16T12:00:30+08:00');

    expect(formatChatTime('2026-11-16T11:59:45+08:00', now)).toBe('刚刚');
    expect(formatChatTime('2026-11-16T09:08:00+08:00', now)).toBe('09:08');
    expect(formatChatTime('2026-11-15T23:00:00+08:00', now)).toBe('昨天');
    expect(formatChatTime('2026-11-12T10:00:00+08:00', now)).toBe('11月12日');
  });

  it('shows MaMai and partner as conversations with latest text and unread dots', async () => {
    const openMaMai = jest.fn();
    const openPartner = jest.fn();
    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <MessagesScreenView
          partnerName="阿屿"
          partnerAvatarKey="sky"
          partnerSummary={{
            latest: {
              id: 'partner-latest',
              couple_id: 'couple-1',
              sender_id: 'partner-1',
              content: '晚一点给你打电话。',
              message_type: 'text',
              created_at: '2026-11-16T11:59:50+08:00',
            },
            unread_count: 2,
          }}
          mamaiLatest={{
            id: 'mamai-latest',
            author: 'mamai',
            text: '今天想聊哪件小事？',
            time: '刚刚',
            createdAt: '2026-11-16T11:59:55+08:00',
          }}
          mamaiUnread
          now={new Date('2026-11-16T12:00:30+08:00')}
          onOpenMaMai={openMaMai}
          onOpenPartner={openPartner}
        />
      </SafeAreaProvider>,
    );

    expect(screen.getByText('麦麦')).toBeTruthy();
    expect(screen.getByLabelText('麦麦黄色玩偶头像')).toBeTruthy();
    expect(screen.queryByText('麦麦帮你留了一段话')).toBeNull();
    expect(screen.getByText('今天想聊哪件小事？')).toBeTruthy();
    expect(screen.getByText('阿屿')).toBeTruthy();
    expect(screen.getByText('晚一点给你打电话。')).toBeTruthy();
    expect(screen.getAllByText('刚刚')).toHaveLength(2);
    expect(screen.getByLabelText('1 条麦麦未读消息')).toBeTruthy();
    expect(screen.getByLabelText('2 条伴侣未读消息')).toBeTruthy();
    expect(screen.getByText('2')).toBeTruthy();

    await fireEvent.press(screen.getByText('麦麦'));
    expect(openMaMai).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByText('阿屿'));
    expect(openPartner).toHaveBeenCalledTimes(1);
  });

  it('formats media, capsule, and recalled message previews instead of showing blanks', () => {
    const base = {
      id: 'm1',
      couple_id: 'c1',
      sender_id: 'u1',
      content: '',
      created_at: '2026-11-16T12:00:00Z',
    };
    expect(formatLatestMessagePreview(null)).toBe('还没有消息');
    expect(formatLatestMessagePreview({ ...base, message_type: 'voice' })).toBe('[语音]');
    expect(formatLatestMessagePreview({ ...base, message_type: 'image' })).toBe('[图片]');
    expect(formatLatestMessagePreview({ ...base, message_type: 'video' })).toBe('[视频]');
    expect(
      formatLatestMessagePreview({
        ...base,
        message_type: 'file',
        metadata: { file_name: '旅行计划.pdf' },
      }),
    ).toBe('[文件] 旅行计划.pdf');
    expect(
      formatLatestMessagePreview({
        ...base,
        message_type: 'capsule',
        content: '今天辛苦啦',
      }),
    ).toBe('[情感胶囊] 轻点开启');
    expect(
      formatLatestMessagePreview({
        ...base,
        message_type: 'text',
        content: '原消息',
        recalled_at: '2026-11-16T12:01:00Z',
      }),
    ).toBe('消息已撤回');
  });

  it('shows only MaMai on the Messages tab when the user is not paired yet', async () => {
    const openMaMai = jest.fn();
    const openPartner = jest.fn();
    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <MessagesScreenView
          isPaired={false}
          partnerName="伴侣"
          partnerSummary={{ latest: null, unread_count: 0 }}
          mamaiLatest={null}
          mamaiUnread={false}
          onOpenMaMai={openMaMai}
          onOpenPartner={openPartner}
        />
      </SafeAreaProvider>,
    );

    expect(screen.getByText('麦麦')).toBeTruthy();
    expect(screen.queryByText('伴侣')).toBeNull();
    await fireEvent.press(screen.getByText('麦麦'));
    expect(openMaMai).toHaveBeenCalledTimes(1);
  });

  it('shows a warm [草稿] prefix when an unsent partner conversation draft exists', async () => {
    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <MessagesScreenView
          isPaired
          partnerName="阿屿"
          partnerSummary={{ latest: null, unread_count: 0 }}
          draftPreview="还没发出去的一句话"
          mamaiLatest={null}
          mamaiUnread={false}
          onOpenMaMai={jest.fn()}
          onOpenPartner={jest.fn()}
        />
      </SafeAreaProvider>,
    );

    expect(screen.getByText(/\[草稿\]/)).toBeTruthy();
    expect(screen.getByText(/还没发出去的一句话/)).toBeTruthy();
  });
});
