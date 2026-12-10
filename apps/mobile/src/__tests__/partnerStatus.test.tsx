import { fireEvent, render } from '@testing-library/react-native';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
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

async function renderConversation() {
  return await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <PrototypeProvider>
        <ConversationScreen
          transport={createConversationTransport()}
          currentUserId={aliceId}
          partnerName="林屿"
        />
      </PrototypeProvider>
    </SafeAreaProvider>,
  );
}

describe('沟通状态前端移除（v4 票04）', () => {
  it('聊天页无沟通状态横幅、调整入口与状态弹窗文案', async () => {
    const screen = await renderConversation();
    expect(await screen.findByText('今天晚一点再聊。')).toBeTruthy();

    expect(screen.queryByText('当前没有设置沟通状态')).toBeNull();
    expect(screen.queryByText(/现在可以聊|需要缓一缓|暂时不方便回复/)).toBeNull();
    expect(screen.queryByText('调整')).toBeNull();
    expect(screen.queryByText('现在的沟通状态')).toBeNull();
    expect(screen.queryByText('清除当前状态')).toBeNull();
  });

  it('工具栏只剩相册/拍照/文件/双边沟通，无沟通状态按钮', async () => {
    const screen = await renderConversation();
    await fireEvent.press(screen.getByLabelText('更多操作'));

    expect(await screen.findByText('相册')).toBeTruthy();
    expect(screen.getByText('拍照')).toBeTruthy();
    expect(screen.getByText('文件')).toBeTruthy();
    expect(screen.getByText('双边沟通')).toBeTruthy();
    expect(screen.queryByText('沟通状态')).toBeNull();
  });

  it('前端沟通状态接口客户端与类型已删除，不再调用该接口', () => {
    const mobileRoot = join(__dirname, '..', '..');
    expect(existsSync(join(mobileRoot, 'src/api/partnerStatus.ts'))).toBe(false);
    expect(existsSync(join(mobileRoot, 'src/status/types.ts'))).toBe(false);
  });
});
