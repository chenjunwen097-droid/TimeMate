import { act, fireEvent, render } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { PrivateVentScreen } from '@/app/private-vent';
import { ConversationScreen } from '@/messages/ConversationScreen';
import { createPrivateVentTransport } from '@/api/privateVent';
import type { AuthenticatedRequest } from '@/api/client';
import type {
  ConversationTransport,
  MessageEventHandlers,
  RealtimeMessage,
  RealtimeMessageRead,
} from '@/messages/transport';
import type {
  PrivateReflection,
  PrivateVentTransport,
} from '@/privateVent/types';
import { PrototypeProvider, usePrototype } from '@/prototype/PrototypeContext';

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

const reflection: PrivateReflection = {
  id: 'private-1',
  source_text: '今天等消息的时候我有点失落。',
  analysis: {
    surface_emotion: '可能夹杂着失落和想念。',
    triggering_event: '等待对方回复时，脑海里出现了不安。',
    possible_need: '需要被回应，也需要一个可预期的时间。',
    desired_response: '希望先被理解，再一起约定方便的沟通时间。',
  },
  drafts: {
    emotion_only: '我现在有点失落，也有点想你。',
    need_minimal: '我有些不安，能不能告诉我什么时候方便回？',
    original: '今天等消息的时候我有点失落。',
  },
  created_at: '2026-11-15T10:00:00Z',
  expires_at: '2026-12-15T10:00:00Z',
};

function createTransport(
  overrides: Partial<PrivateVentTransport> = {},
): PrivateVentTransport {
  return {
    createReflection: jest.fn(async () => reflection),
    ...overrides,
  };
}

async function renderPrivateVent(transport: PrivateVentTransport) {
  return await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <PrototypeProvider>
        <PrivateVentScreen transport={transport} />
      </PrototypeProvider>
    </SafeAreaProvider>,
  );
}

describe('Private Vent text journey', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders four private interpretation dimensions and three drafts', async () => {
    const createReflection = jest.fn(async () => reflection);
    const screen = await renderPrivateVent(createTransport({ createReflection }));

    await fireEvent.changeText(
      screen.getByLabelText('Private Vent 输入'),
      reflection.source_text,
    );
    await fireEvent.press(screen.getByText('帮我理一理'));

    expect(await screen.findByText('表层情绪')).toBeTruthy();
    expect(screen.getByText('触发事件')).toBeTruthy();
    expect(screen.getByText('可能的需要')).toBeTruthy();
    expect(screen.getByText('期望的回应')).toBeTruthy();
    expect(screen.getByText('这是私密解释，不是事实判定或诊断。')).toBeTruthy();
    expect(screen.getByText('只说心情')).toBeTruthy();
    expect(screen.getByText('说需要')).toBeTruthy();
    expect(screen.getByText('说完整')).toBeTruthy();
    expect(createReflection).toHaveBeenCalledWith(reflection.source_text);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('shows loading and a retryable error state', async () => {
    let rejectReflection: (error: Error) => void = () => {};
    const createReflection = jest.fn(
      () =>
        new Promise<PrivateReflection>((_resolve, reject) => {
          rejectReflection = reject;
        }),
    );
    const screen = await renderPrivateVent(createTransport({ createReflection }));
    await fireEvent.changeText(
      screen.getByLabelText('Private Vent 输入'),
      '我想先整理一下。',
    );
    await fireEvent.press(screen.getByText('帮我理一理'));

    expect(await screen.findByText('正在听你把话说完')).toBeTruthy();
    await act(async () => {
      rejectReflection(new Error('network unavailable'));
    });

    expect(await screen.findByText('这次没有整理成功')).toBeTruthy();
    expect(screen.getByText('重新整理')).toBeTruthy();
  });

  it('keeps edits to each draft independent', async () => {
    const screen = await renderPrivateVent(createTransport());
    await fireEvent.changeText(
      screen.getByLabelText('Private Vent 输入'),
      reflection.source_text,
    );
    await fireEvent.press(screen.getByText('帮我理一理'));
    expect(await screen.findByText('只说心情')).toBeTruthy();

    await fireEvent.changeText(
      screen.getByLabelText('编辑表达草稿：说需要'),
      '这是我自己改过的需要表达。',
    );
    await fireEvent.press(screen.getByText('只说心情'));
    await fireEvent.changeText(
      screen.getByLabelText('编辑表达草稿：只说心情'),
      '这是我自己改过的心情。',
    );
    await fireEvent.press(screen.getByText('说需要'));

    expect(screen.getByLabelText('编辑表达草稿：说需要').props.value).toBe(
      '这是我自己改过的需要表达。',
    );
    await fireEvent.press(screen.getByText('只说心情'));
    expect(screen.getByLabelText('编辑表达草稿：只说心情').props.value).toBe(
      '这是我自己改过的心情。',
    );
  });

  it('opens privately without analysis, messages, or safety controls', async () => {
    const createReflection = jest.fn(async () => reflection);
    const screen = await renderPrivateVent(createTransport({ createReflection }));

    expect(screen.getByText('这里不用先考虑对方怎么想')).toBeTruthy();
    expect(createReflection).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.queryByText(/紧急/)).toBeNull();
    expect(screen.queryByText(/安全联系人/)).toBeNull();
  });

  it('uses the authenticated Private Vent REST contract', async () => {
    const request = jest.fn(async () => reflection) as unknown as AuthenticatedRequest;
    const transport = createPrivateVentTransport(request);

    await transport.createReflection(reflection.source_text);

    expect(request).toHaveBeenCalledWith('/api/v1/private-vents', {
      method: 'POST',
      body: JSON.stringify({ text: reflection.source_text }),
    });
  });

  it('transfers only after explicit choice and sends ordinary text later', async () => {
    const sendMessage = jest.fn(async (content: string): Promise<RealtimeMessage> => ({
      id: 'message-from-draft',
      couple_id: 'couple-1',
      sender_id: 'user-alice',
      content,
      message_type: 'text',
      created_at: '2026-11-15T10:05:00Z',
    }));
    const messageTransport: ConversationTransport = {
      loadPage: jest.fn(async () => ({ items: [], next_cursor: null })),
      sendMessage,
      markRead: jest.fn(
        async (messageId: string): Promise<RealtimeMessageRead> => ({
          message_id: messageId,
          reader_id: 'user-alice',
          read_at: '2026-11-15T10:05:00Z',
        }),
      ),
      subscribe: jest.fn((_handlers: MessageEventHandlers) => jest.fn()),
    };
    const privateTransport = createTransport();

    function JourneyHarness() {
      const [stage, setStage] = useState<'private' | 'away' | 'conversation'>(
        'private',
      );
      const { composerDraft } = usePrototype();
      return (
        <>
          {stage === 'private' ? (
            <PrivateVentScreen transport={privateTransport} />
          ) : null}
          {stage === 'away' ? <Text>另一个页面</Text> : null}
          {stage === 'conversation' ? (
            <ConversationScreen
              transport={messageTransport}
              currentUserId="user-alice"
              partnerName="林屿"
            />
          ) : null}
          <Text testID="composer-draft">{composerDraft}</Text>
          <Pressable
            accessibilityLabel="离开私密页面"
            onPress={() => setStage('away')}
          >
            <Text>离开私密页面</Text>
          </Pressable>
          <Pressable
            accessibilityLabel="打开对话"
            onPress={() => setStage('conversation')}
          >
            <Text>打开对话</Text>
          </Pressable>
        </>
      );
    }

    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <PrototypeProvider>
          <JourneyHarness />
        </PrototypeProvider>
      </SafeAreaProvider>,
    );
    await fireEvent.changeText(
      screen.getByLabelText('Private Vent 输入'),
      reflection.source_text,
    );
    await fireEvent.press(screen.getByText('帮我理一理'));
    expect(await screen.findByText('只说心情')).toBeTruthy();

    await fireEvent.press(screen.getByText('只说心情'));
    await fireEvent.changeText(
      screen.getByLabelText('编辑表达草稿：只说心情'),
      '这是准备稍后发送的普通文字。',
    );
    await fireEvent.press(screen.getByText('放到对话里再决定'));

    expect(screen.getByTestId('composer-draft').props.children).toBe(
      '这是准备稍后发送的普通文字。',
    );
    expect(router.replace).toHaveBeenCalledWith('/conversation');
    expect(sendMessage).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByLabelText('离开私密页面'));
    expect(screen.getByText('另一个页面')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('打开对话'));
    expect(screen.getByLabelText('消息输入框').props.value).toBe(
      '这是准备稍后发送的普通文字。',
    );
    await fireEvent.press(screen.getByLabelText('发送消息'));

    expect(sendMessage).toHaveBeenCalledWith(
      '这是准备稍后发送的普通文字。',
      expect.any(String),
    );
    expect(screen.queryByText('MaMai')).toBeNull();
  });
});
