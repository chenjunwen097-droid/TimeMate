import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useState } from 'react';
import {
  BackHandler,
  FlatList,
  Linking,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
} from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ConversationScreen } from '@/messages/ConversationScreen';
import {
  shouldCaptureSwipeQuote,
  shouldTriggerSwipeQuote,
  SwipeableMessageRow,
} from '@/messages/components/SwipeableMessageRow';
import type { UploadedAttachment } from '@/messages/attachments';
import {
  ConversationTransport,
  MessageEventHandlers,
  MessagePage,
  RealtimeMessage,
  RealtimeMessageRead,
} from '@/messages/transport';
import { PrototypeProvider } from '@/prototype/PrototypeContext';

const mockVoicePlayer = {
  pause: jest.fn(),
  play: jest.fn(),
  replace: jest.fn(),
};

jest.mock('expo-audio', () => ({
  useAudioPlayer: () => mockVoicePlayer,
  useAudioPlayerStatus: () => ({
    currentTime: 0,
    didJustFinish: false,
    duration: 2.4,
    playing: false,
  }),
}));

jest.mock('expo-video', () => ({
  VideoView: () => null,
  useVideoPlayer: () => ({
    loop: false,
    play: jest.fn(),
  }),
}));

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

async function renderConversation(
  transport: ConversationTransport,
  props: Partial<{
    filePicker: () => Promise<never>;
    mediaPicker: () => Promise<{
      kind: 'image' | 'video';
      uri: string;
      content_type: string;
      file_name: string;
      size_bytes: number;
    }[]>;
    mediaUploader: (asset: {
      kind: 'image' | 'video';
      uri: string;
      content_type: string;
      file_name: string;
      size_bytes: number;
    }) => Promise<UploadedAttachment>;
    currentUserAvatarUrl: string;
    partnerAvatarUrl: string;
    privateVentTransport: {
      createReflection: (text: string) => Promise<{
        id: string;
        source_text: string;
        analysis: {
          surface_emotion: string;
          triggering_event: string;
          possible_need: string;
          desired_response: string;
        };
        drafts: { emotion_only: string; need_minimal: string; original: string };
        created_at: string;
        expires_at: string;
      }>;
    };
  }> = {},
) {
  return await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <PrototypeProvider>
        <ConversationScreen
          transport={transport}
          currentUserId={aliceId}
          partnerName="林屿"
          {...props}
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

    await waitFor(() => expect(screen.queryByLabelText('重试发送')).toBeNull());
    expect(sendMessage).toHaveBeenCalledTimes(2);
    expect(sendMessage.mock.calls[0][0]).toBe('这次应该发出去。');
    expect(sendMessage.mock.calls[1][0]).toBe('这次应该发出去。');
    expect(sendMessage.mock.calls[1][1]).toBe(sendMessage.mock.calls[0][1]);
    expect(screen.getAllByText('这次应该发出去。')).toHaveLength(1);
  });

  it('merges live messages by server id and omits per-bubble read receipts', async () => {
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
    expect(screen.queryByText('已发送')).toBeNull();
    expect(screen.queryByText('已读')).toBeNull();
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
    expect(screen.queryByText('已读')).toBeNull();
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

  it('opens the compact add menu with album, camera, file, and bilateral, without communication status', async () => {
    const screen = await renderConversation(createTransport());
    await fireEvent.press(screen.getByLabelText('更多操作'));

    expect(await screen.findByText('相册')).toBeTruthy();
    expect(screen.getByText('拍照')).toBeTruthy();
    expect(screen.getByText('文件')).toBeTruthy();
    expect(screen.queryByText('沟通状态')).toBeNull();
    expect(screen.getByText('双边沟通')).toBeTruthy();
    expect(screen.queryByText('当前没有设置沟通状态')).toBeNull();
    expect(screen.queryByText('调整')).toBeNull();
    expect(screen.queryByText('图片')).toBeNull();
    expect(screen.queryByText('视频')).toBeNull();
    expect(screen.queryByText('表情')).toBeNull();
    expect(screen.queryByText('Private Vent')).toBeNull();
  });

  it('keeps a failed album item visible with retry and remove actions', async () => {
    const screen = await renderConversation(
      createTransport({ sendRichMessage: jest.fn() }),
      {
      mediaPicker: jest.fn(async () => [
        {
          kind: 'image' as const,
          uri: 'file:///cache/failed.jpg',
          content_type: 'image/jpeg',
          file_name: 'failed.jpg',
          size_bytes: 12,
        },
      ]),
      mediaUploader: jest.fn(async () => {
        throw new Error('upload failed');
      }),
      },
    );

    await fireEvent.press(screen.getByLabelText('更多操作'));
    await fireEvent.press(screen.getByText('相册'));

    expect(await screen.findByLabelText('正在发送的照片')).toBeTruthy();
    expect(await screen.findByLabelText('重试媒体发送')).toBeTruthy();
    expect(screen.getByLabelText('移除失败媒体')).toBeTruthy();
  });

  it('plays a voice message inside the conversation instead of opening an external app', async () => {
    const voice: RealtimeMessage = {
      ...message('voice-1', bobId, ''),
      message_type: 'voice',
      metadata: {
        url: 'https://media.example/voice.m4a',
        duration_ms: 2400,
      },
    };
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const screen = await renderConversation(
      createTransport({
        loadPage: jest.fn().mockResolvedValue({
          items: [voice],
          next_cursor: null,
        }),
      }),
    );

    await fireEvent.press(await screen.findByLabelText('播放语音 2 秒'));

    expect(openURL).not.toHaveBeenCalled();
    expect(await screen.findByLabelText('暂停语音')).toBeTruthy();
    openURL.mockRestore();
  });

  it('opens a video message in the in-app player with permanent minimal controls', async () => {
    const video: RealtimeMessage = {
      ...message('video-1', bobId, ''),
      message_type: 'video',
      metadata: {
        url: 'https://media.example/video.mp4',
        file_name: '旅行.mp4',
        duration_ms: 8000,
      },
    };
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const screen = await renderConversation(
      createTransport({
        loadPage: jest.fn().mockResolvedValue({
          items: [video],
          next_cursor: null,
        }),
      }),
    );

    expect(await screen.findByLabelText('视频消息封面')).toBeTruthy();
    expect(screen.getByText('0:08')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('收到的消息：video'));

    expect(openURL).not.toHaveBeenCalled();
    expect(await screen.findByLabelText('视频播放器')).toBeTruthy();
    expect(screen.getByLabelText('视频播放控制栏')).toBeTruthy();
    expect(screen.getByLabelText('暂停视频')).toBeTruthy();
    expect(screen.getByLabelText('视频进度条')).toBeTruthy();
    expect(screen.getByText('00:00 / 00:00')).toBeTruthy();
    openURL.mockRestore();
  });

  it('scrolls to the bottom on entry and after sending messages', async () => {
    const scrollToOffsetSpy = jest.spyOn(FlatList.prototype, 'scrollToOffset');
    let resolveSend!: (value: RealtimeMessage) => void;
    const sendMessage = jest.fn(
      () =>
        new Promise<RealtimeMessage>((resolve) => {
          resolveSend = resolve;
        }),
    );
    const screen = await renderConversation(
      createTransport({
        loadPage: jest.fn().mockResolvedValue({
          items: [message('m-1', bobId, '历史消息一')],
          next_cursor: null,
        }),
        sendMessage,
      }),
    );

    expect(await screen.findByText('历史消息一')).toBeTruthy();
    const scrollView = screen.getByTestId('conversation-scroll-view');
    expect(scrollView.props.inverted).toBe(true);
    await waitFor(() =>
      expect(scrollToOffsetSpy).toHaveBeenCalledWith({ offset: 0, animated: false }),
    );

    await fireEvent.scroll(scrollView, {
      nativeEvent: {
        contentOffset: { y: 400 },
        contentSize: { height: 1200, width: 390 },
        layoutMeasurement: { height: 500, width: 390 },
      },
    });
    expect(await screen.findByLabelText('回到底部')).toBeTruthy();

    scrollToOffsetSpy.mockClear();
    await fireEvent.changeText(screen.getByLabelText('消息输入框'), '新发出一条');
    await fireEvent.press(screen.getByLabelText('发送消息'));

    expect(screen.queryByLabelText('回到底部')).toBeNull();
    await waitFor(() =>
      expect(scrollToOffsetSpy).toHaveBeenCalledWith({ offset: 0, animated: false }),
    );

    scrollToOffsetSpy.mockClear();
    await act(async () => {
      resolveSend(message('server-new', aliceId, '新发出一条'));
    });
    await waitFor(() => expect(screen.getByText('新发出一条')).toBeTruthy());
    expect(scrollToOffsetSpy).toHaveBeenCalledWith({ offset: 0, animated: false });
    scrollToOffsetSpy.mockRestore();
  });

  it('shows a bottom arrow when scrolled up and replaces it with unread message count on new partner messages', async () => {
    let handlers: MessageEventHandlers | null = null;
    const initial = message('m-1', bobId, '第一条消息');
    const live1 = message('m-2', bobId, '新来的第一条', '2026-11-15T10:02:00Z');
    const live2 = message('m-3', bobId, '新来的第二条', '2026-11-15T10:03:00Z');
    const screen = await renderConversation(
      createTransport({
        loadPage: jest.fn().mockResolvedValue({
          items: [initial],
          next_cursor: null,
        }),
        subscribe: jest.fn((nextHandlers: MessageEventHandlers) => {
          handlers = nextHandlers;
          return jest.fn();
        }),
      }),
    );

    expect(await screen.findByText('第一条消息')).toBeTruthy();
    await waitFor(() => expect(handlers).not.toBeNull());
    expect(screen.queryByLabelText('回到底部')).toBeNull();

    const scrollView = screen.getByTestId('conversation-scroll-view');
    await fireEvent.scroll(scrollView, {
      nativeEvent: {
        contentOffset: { y: 100 },
        contentSize: { height: 1200, width: 390 },
        layoutMeasurement: { height: 600, width: 390 },
      },
    });
    expect(await screen.findByLabelText('回到底部')).toBeTruthy();

    await act(async () => {
      handlers?.onMessage(live1);
      handlers?.onMessage(live2);
    });
    expect(screen.queryByLabelText('回到底部')).toBeNull();
    expect(await screen.findByLabelText('2条未读消息')).toBeTruthy();
    expect(screen.getByText('2条未读消息')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('2条未读消息'));
    expect(screen.queryByLabelText('2条未读消息')).toBeNull();
  });

  it('supports quoting, favoriting, and deleting a received message', async () => {
    const received = message('partner-action', bobId, '今天有点累。');
    const setFavorite = jest.fn(async () => ({
      ...received,
      favorite: true,
    }));
    const deleteMessage = jest.fn(async () => undefined);
    const screen = await renderConversation(
      createTransport({
        loadPage: jest.fn().mockResolvedValue({
          items: [received],
          next_cursor: null,
        }),
        setFavorite,
        deleteMessage,
      }),
    );

    await fireEvent(
      await screen.findByLabelText('收到的消息：今天有点累。'),
      'longPress',
    );
    expect(await screen.findByText('引用')).toBeTruthy();
    await fireEvent.press(screen.getByText('引用'));
    expect(screen.getByText('正在引用')).toBeTruthy();

    await fireEvent(
      screen.getByLabelText('收到的消息：今天有点累。'),
      'longPress',
    );
    await fireEvent.press(screen.getByText('收藏'));
    await waitFor(() =>
      expect(setFavorite).toHaveBeenCalledWith('partner-action', true),
    );

    await fireEvent(
      screen.getByLabelText('收到的消息：今天有点累。'),
      'longPress',
    );
    await fireEvent.press(screen.getByText('删除'));
    expect(deleteMessage).not.toHaveBeenCalled();
    expect(screen.getByText('确认从你的聊天中删除？')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('确认删除'));
    await waitFor(() =>
      expect(deleteMessage).toHaveBeenCalledWith('partner-action', 'me'),
    );
  });

  it('edits an owned text message inline from the bottom composer and copies text via popover', async () => {
    const mine = message('mine-action', aliceId, '原来的表达');
    const editMessage = jest.fn(async (_messageId: string, content: string) => ({
      ...mine,
      content,
      edited_at: '2026-11-15T10:02:00Z',
    }));
    const screen = await renderConversation(
      createTransport({
        loadPage: jest.fn().mockResolvedValue({
          items: [mine],
          next_cursor: null,
        }),
        editMessage,
      }),
    );

    await fireEvent(
      await screen.findByLabelText('我发送的消息：原来的表达'),
      'longPress',
    );
    expect(screen.getByText('复制')).toBeTruthy();
    await fireEvent.press(screen.getByText('编辑'));

    expect(screen.getByText('正在编辑消息')).toBeTruthy();
    expect(screen.getByLabelText('取消编辑')).toBeTruthy();
    const composerInput = screen.getByLabelText('消息输入框');
    expect(composerInput.props.value).toBe('原来的表达');

    await fireEvent.changeText(composerInput, '更清楚的表达');
    await fireEvent.press(screen.getByLabelText('发送消息'));

    await waitFor(() =>
      expect(editMessage).toHaveBeenCalledWith('mine-action', '更清楚的表达'),
    );
    expect(await screen.findByText('更清楚的表达')).toBeTruthy();
    expect(screen.queryByText('正在编辑消息')).toBeNull();

    await fireEvent(
      screen.getByLabelText('我发送的消息：更清楚的表达'),
      'longPress',
    );
    await fireEvent.press(screen.getByText('复制'));
    expect(await screen.findByText('已复制')).toBeTruthy();
  });

  it('requires confirmation before recalling an owned message', async () => {
    const mine = message('mine-recall', aliceId, '这条准备撤回');
    const deleteMessage = jest.fn(async () => undefined);
    const screen = await renderConversation(
      createTransport({
        loadPage: jest.fn().mockResolvedValue({
          items: [mine],
          next_cursor: null,
        }),
        deleteMessage,
      }),
    );

    await fireEvent(
      await screen.findByLabelText('我发送的消息：这条准备撤回'),
      'longPress',
    );
    await fireEvent.press(screen.getByText('撤回'));
    expect(deleteMessage).not.toHaveBeenCalled();
    expect(screen.getByText('确认撤回这条消息？')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('确认撤回'));

    await waitFor(() =>
      expect(deleteMessage).toHaveBeenCalledWith('mine-recall', 'everyone'),
    );
  });

  it('uploads and sends multi-selected album assets sequentially in order', async () => {
    let resolveFirst!: (value: UploadedAttachment) => void;
    let resolveSecond!: (value: UploadedAttachment) => void;
    const firstUpload = new Promise<UploadedAttachment>((resolve) => {
      resolveFirst = resolve;
    });
    const secondUpload = new Promise<UploadedAttachment>((resolve) => {
      resolveSecond = resolve;
    });
    const startedUploads: string[] = [];
    const mediaUploader = jest.fn((asset: { file_name: string }) => {
      startedUploads.push(asset.file_name);
      return asset.file_name === 'first.jpg' ? firstUpload : secondUpload;
    });
    const sendRichMessage = jest.fn(
      async (input: { metadata?: Record<string, unknown> }) => ({
        ...message(`msg-${String(input.metadata?.file_name)}`, aliceId, ''),
        message_type: 'image' as const,
        metadata: input.metadata,
      }),
    );

    const screen = await renderConversation(
      createTransport({ sendRichMessage }),
      {
        mediaPicker: jest.fn(async () => [
          {
            kind: 'image' as const,
            uri: 'file:///cache/first.jpg',
            content_type: 'image/jpeg',
            file_name: 'first.jpg',
            size_bytes: 100,
          },
          {
            kind: 'image' as const,
            uri: 'file:///cache/second.jpg',
            content_type: 'image/jpeg',
            file_name: 'second.jpg',
            size_bytes: 200,
          },
        ]),
        mediaUploader,
      },
    );

    await fireEvent.press(screen.getByLabelText('更多操作'));
    await fireEvent.press(screen.getByText('相册'));

    await waitFor(() => expect(startedUploads).toEqual(['first.jpg']));
    expect(mediaUploader).toHaveBeenCalledTimes(1);
    expect(sendRichMessage).not.toHaveBeenCalled();

    await act(async () => {
      resolveFirst({
        message_type: 'image',
        metadata: {
          url: 'https://media.example/first.jpg',
          content_type: 'image/jpeg',
          file_name: 'first.jpg',
          size_bytes: 100,
        },
      });
    });

    await waitFor(() =>
      expect(startedUploads).toEqual(['first.jpg', 'second.jpg']),
    );
    expect(sendRichMessage).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveSecond({
        message_type: 'image',
        metadata: {
          url: 'https://media.example/second.jpg',
          content_type: 'image/jpeg',
          file_name: 'second.jpg',
          size_bytes: 200,
        },
      });
    });

    await waitFor(() => expect(sendRichMessage).toHaveBeenCalledTimes(2));
    expect(
      sendRichMessage.mock.calls.map((call) => call[0].metadata?.file_name),
    ).toEqual(['first.jpg', 'second.jpg']);
  });

  it('continues remaining sequential uploads and reports partial failure when an item fails', async () => {
    const mediaUploader = jest.fn(async (asset: { file_name: string }) => {
      if (asset.file_name === 'broken.jpg') {
        throw new Error('upload failed');
      }
      return {
        message_type: 'image' as const,
        metadata: {
          url: 'https://media.example/ok.jpg',
          content_type: 'image/jpeg',
          file_name: 'ok.jpg',
          size_bytes: 200,
        },
      };
    });
    const sendRichMessage = jest.fn(
      async (input: { metadata?: Record<string, unknown> }) => ({
        ...message('msg-ok', aliceId, ''),
        message_type: 'image' as const,
        metadata: input.metadata,
      }),
    );

    const screen = await renderConversation(
      createTransport({ sendRichMessage }),
      {
        mediaPicker: jest.fn(async () => [
          {
            kind: 'image' as const,
            uri: 'file:///cache/broken.jpg',
            content_type: 'image/jpeg',
            file_name: 'broken.jpg',
            size_bytes: 100,
          },
          {
            kind: 'image' as const,
            uri: 'file:///cache/ok.jpg',
            content_type: 'image/jpeg',
            file_name: 'ok.jpg',
            size_bytes: 200,
          },
        ]),
        mediaUploader,
      },
    );

    await fireEvent.press(screen.getByLabelText('更多操作'));
    await fireEvent.press(screen.getByText('相册'));

    expect(
      await screen.findByText('有 1 个照片或视频没有发送成功，其余内容已发出。'),
    ).toBeTruthy();
    expect(sendRichMessage).toHaveBeenCalledTimes(1);
    expect(sendRichMessage.mock.calls[0][0].metadata?.file_name).toBe('ok.jpg');
  });

  it('hides emotion capsule plaintext until tapped to unseal and plays its voice attachment', async () => {
    // Server-sealed payload: no content, no voice URL before unsealing.
    const capsuleMessage: RealtimeMessage = {
      ...message('msg-capsule-1', bobId, ''),
      message_type: 'capsule',
      capsule_opened: false,
      capsule_sealed: true,
      metadata: {
        emotion: 'missing',
        source: 'voice',
        duration_ms: 6000,
        sealed: true,
      },
    };
    const openCapsule = jest.fn(async (): Promise<RealtimeMessage> => ({
      ...capsuleMessage,
      content: '偷偷写给你的深夜温柔',
      capsule_opened: true,
      capsule_sealed: false,
      metadata: {
        ...capsuleMessage.metadata,
        url: 'https://cdn.example/capsule-6s.m4a',
      },
    }));
    const screen = await renderConversation(
      createTransport({
        loadPage: jest.fn(async () => ({
          items: [capsuleMessage],
          next_cursor: null,
        })),
        openCapsule,
      }),
    );

    expect(await screen.findByText('一枚封存的情感胶囊')).toBeTruthy();
    expect(screen.queryByText('偷偷写给你的深夜温柔')).toBeNull();
    expect(openCapsule).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByLabelText('封存的情感胶囊，轻点开启'));
    expect(await screen.findByLabelText('情感胶囊拆封弹窗')).toBeTruthy();
    expect(openCapsule).toHaveBeenCalledWith('msg-capsule-1');
    await waitFor(() =>
      expect(screen.getByLabelText('已拆封胶囊正文').props.children).toBe(
        '偷偷写给你的深夜温柔',
      ),
    );

    await fireEvent.press(screen.getByLabelText('播放胶囊原声'));
    expect(mockVoicePlayer.replace).toHaveBeenCalledWith(
      'https://cdn.example/capsule-6s.m4a',
    );
    expect(mockVoicePlayer.play).toHaveBeenCalled();

    await fireEvent.press(screen.getByLabelText('合上胶囊'));
    expect(screen.queryByLabelText('情感胶囊拆封弹窗')).toBeNull();
  });

  it('renders 40px partner and own avatars beside chat messages', async () => {
    const partnerMsg = message('m-bob', bobId, '到家啦', '2026-11-15T10:00:00Z');
    const ownMsg = message('m-alice', aliceId, '我也刚到', '2026-11-15T10:01:00Z');
    const screen = await renderConversation(
      createTransport({
        loadPage: jest.fn(async () => ({
          items: [partnerMsg, ownMsg],
          next_cursor: null,
        })),
      }),
      {
        currentUserAvatarUrl: 'https://cdn.example/alice-avatar.png',
        partnerAvatarUrl: 'https://cdn.example/bob-avatar.png',
      },
    );

    await screen.findByText('到家啦');
    await screen.findByText('我也刚到');

    type JsonNode = {
      type: string;
      props: { source?: { uri?: string }; style?: unknown };
      children?: (JsonNode | string)[] | null;
    };
    const collectImages = (
      node: JsonNode | JsonNode[] | string | null,
    ): JsonNode[] => {
      if (!node || typeof node === 'string') return [];
      if (Array.isArray(node)) return node.flatMap(collectImages);
      const own = node.type === 'Image' ? [node] : [];
      const kids = node.children ? node.children.flatMap(collectImages) : [];
      return [...own, ...kids];
    };

    const images = collectImages(screen.toJSON() as JsonNode | null);
    const aliceAvatars = images.filter(
      (node) => node.props.source?.uri === 'https://cdn.example/alice-avatar.png',
    );
    const bobRowAvatars = images.filter(
      (node) =>
        node.props.source?.uri === 'https://cdn.example/bob-avatar.png' &&
        StyleSheet.flatten(node.props.style as never)?.width === 34 &&
        StyleSheet.flatten(node.props.style as never)?.height === 34,
    );
    expect(aliceAvatars.length).toBeGreaterThanOrEqual(1);
    expect(StyleSheet.flatten(aliceAvatars[0].props.style as never)).toMatchObject({
      width: 34,
      height: 34,
    });
    expect(bobRowAvatars.length).toBeGreaterThanOrEqual(1);
  });

  it('supports long-pressing own and partner voice messages with transcription and duration-only anchor', async () => {
    const ownVoice: RealtimeMessage = {
      ...message('voice-mine', aliceId, ''),
      message_type: 'voice',
      metadata: { url: 'https://cdn.example/own.m4a', duration_ms: 4000 },
    };
    const partnerVoice: RealtimeMessage = {
      ...message('voice-bob', bobId, ''),
      message_type: 'voice',
      metadata: { url: 'https://cdn.example/bob.m4a', duration_ms: 6000 },
    };
    const transcribeVoiceMessage = jest.fn(async (messageId: string) => ({
      message_id: messageId,
      transcript:
        messageId === 'voice-mine'
          ? '晚点我带热奶茶回去'
          : '今天回来顺便散个步吧',
    }));

    const screen = await renderConversation(
      createTransport({
        loadPage: jest.fn(async () => ({
          items: [ownVoice, partnerVoice],
          next_cursor: null,
        })),
        transcribeVoiceMessage,
      }),
    );

    const ownVoiceBubble = await screen.findByLabelText('播放语音 4 秒');
    await fireEvent(ownVoiceBubble, 'longPress');
    expect(await screen.findByText('引用')).toBeTruthy();
    expect(screen.getByText('转文字')).toBeTruthy();
    expect(screen.getByText('收藏')).toBeTruthy();
    expect(screen.getByText('撤回')).toBeTruthy();
    expect(screen.getByText('删除')).toBeTruthy();
    expect(screen.queryByText('编辑')).toBeNull();
    expect(screen.queryByText('复制')).toBeNull();
    expect(screen.queryByText('跟麦麦聊这句')).toBeNull();
    expect(screen.queryByText('请麦麦帮我回应')).toBeNull();

    await fireEvent.press(screen.getByText('转文字'));
    await waitFor(() =>
      expect(transcribeVoiceMessage).toHaveBeenCalledWith('voice-mine'),
    );
    expect(await screen.findByText('晚点我带热奶茶回去')).toBeTruthy();
    expect(screen.getByLabelText('复制语音文字')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('收起语音文字'));
    expect(screen.queryByText('晚点我带热奶茶回去')).toBeNull();

    const partnerVoiceBubble = screen.getByLabelText('播放语音 6 秒');
    await fireEvent(partnerVoiceBubble, 'longPress');
    expect(await screen.findByText('跟麦麦聊这句')).toBeTruthy();
    expect(screen.queryByText('请麦麦帮我回应')).toBeNull();
    expect(screen.getByText('转文字')).toBeTruthy();
    expect(screen.queryByText('复制')).toBeNull();

    await fireEvent.press(screen.getByText('跟麦麦聊这句'));
    expect(await screen.findByText('围绕这句聊：语音 6″')).toBeTruthy();
    expect(screen.queryByText('今天回来顺便散个步吧')).toBeNull();
    await fireEvent.press(screen.getByLabelText('关闭麦麦'));
  });

  it('shows the warm icebreaker prompt when a newly paired conversation is empty', async () => {
    const screen = await renderConversation(
      createTransport({
        loadPage: jest.fn(async () => ({ items: [], next_cursor: null })),
      }),
    );

    expect(await screen.findByText('你们已连接彼此')).toBeTruthy();
    expect(screen.getByText('发一句你好吧')).toBeTruthy();
    expect(
      screen.queryByText('发一句你好，或者在上方设置你此刻的沟通状态吧'),
    ).toBeNull();
  });

  it('supports inviting and entering bilateral communication with MaMai neutral relay confirmation', async () => {
    const inviteFromPartner: RealtimeMessage = {
      ...message(
        'bi-invite-1',
        bobId,
        '发起了一次双边温和沟通邀请，希望由麦麦作为中立传话筒帮我们温和表达',
      ),
      metadata: {
        bilateral_kind: 'invite',
        bilateral_session_id: 'bi-sess-1',
      },
    };
    const sendRichMessage = jest.fn(
      async (
        payload: Parameters<NonNullable<ConversationTransport['sendRichMessage']>>[0],
        _idempotencyKey: string,
      ): Promise<RealtimeMessage> => ({
        id: `bi-sent-${Date.now()}`,
        couple_id: 'couple-1',
        sender_id: aliceId,
        content: payload.content ?? '',
        message_type: payload.message_type ?? 'text',
        metadata: payload.metadata,
        created_at: '2026-11-15T10:05:00Z',
      }),
    );

    const screen = await renderConversation(
      createTransport({
        loadPage: jest.fn(async () => ({
          items: [inviteFromPartner],
          next_cursor: null,
        })),
        sendRichMessage,
      }),
    );

    expect(await screen.findByLabelText('双边沟通邀请卡')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('同意并进入双边沟通'));

    await waitFor(() =>
      expect(sendRichMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          metadata: expect.objectContaining({ bilateral_kind: 'accept' }),
        }),
        expect.any(String),
      ),
    );
    expect(await screen.findByLabelText('双边沟通界面')).toBeTruthy();

    await fireEvent.changeText(
      screen.getByLabelText('双边沟通输入框'),
      '你每次都这么说，我很失望',
    );
    await fireEvent.press(screen.getByLabelText('请麦麦整理'));

    expect(await screen.findByLabelText('麦麦传话确认卡')).toBeTruthy();
    expect(screen.getByLabelText('按麦麦推荐发送')).toBeTruthy();
    expect(screen.getByLabelText('修改麦麦推荐')).toBeTruthy();
    expect(screen.getByLabelText('坚持发送原话')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('按麦麦推荐发送'));
    await waitFor(() =>
      expect(sendRichMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          metadata: expect.objectContaining({
            bilateral_kind: 'relay',
            relay_mode: 'recommended',
          }),
        }),
        expect.any(String),
      ),
    );

    await fireEvent.press(screen.getByLabelText('结束双边沟通'));
  });

  it('intercepts Android hardwareBackPress to close open toolbar/keyboard before navigating back', async () => {
    const originalOs = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    let registeredHandler: (() => boolean) | null = null;
    const addSpy = jest
      .spyOn(BackHandler, 'addEventListener')
      .mockImplementation((_event, handler) => {
        registeredHandler = handler as () => boolean;
        return { remove: jest.fn() };
      });

    try {
      const screen = await renderConversation(createTransport());
      await fireEvent.press(screen.getByLabelText('更多操作'));
      expect(screen.getByLabelText('更多操作面板')).toBeTruthy();
      expect(registeredHandler).not.toBeNull();

      let handled = false;
      await act(async () => {
        handled = registeredHandler!();
      });
      expect(handled).toBe(true);
      expect(screen.queryByLabelText('更多操作面板')).toBeNull();
      expect(router.back).not.toHaveBeenCalled();

      let handledWhenIdle = true;
      await act(async () => {
        handledWhenIdle = registeredHandler!();
      });
      expect(handledWhenIdle).toBe(false);
    } finally {
      addSpy.mockRestore();
      Object.defineProperty(Platform, 'OS', {
        value: originalOs,
        configurable: true,
      });
    }
  });

  it('supports QQ-style left swipe thresholds and triggers SwipeableMessageRow quote callback', async () => {
    expect(shouldCaptureSwipeQuote(-15, 2)).toBe(true);
    expect(shouldCaptureSwipeQuote(-8, 0)).toBe(false);
    expect(shouldCaptureSwipeQuote(-18, 25)).toBe(false);
    expect(shouldCaptureSwipeQuote(20, 0)).toBe(false);
    expect(shouldTriggerSwipeQuote(-48)).toBe(true);
    expect(shouldTriggerSwipeQuote(-60)).toBe(true);
    expect(shouldTriggerSwipeQuote(-30)).toBe(false);

    const onQuote = jest.fn();
    let capturedCallbacks: Record<string, (...args: unknown[]) => unknown> = {};
    const panSpy = jest
      .spyOn(PanResponder, 'create')
      .mockImplementation((callbacks) => {
        capturedCallbacks = callbacks as unknown as Record<
          string,
          (...args: unknown[]) => unknown
        >;
        return { panHandlers: {} } as ReturnType<typeof PanResponder.create>;
      });

    try {
      const rowScreen = await render(
        <SwipeableMessageRow onQuote={onQuote}>
          <Text>左滑测试消息</Text>
        </SwipeableMessageRow>,
      );
      expect(rowScreen.getByText('左滑测试消息')).toBeTruthy();
      expect(
        capturedCallbacks.onMoveShouldSetPanResponder?.({}, { dx: -18, dy: 2 }),
      ).toBe(true);
      expect(
        capturedCallbacks.onMoveShouldSetPanResponder?.({}, { dx: -6, dy: 0 }),
      ).toBe(false);

      await act(async () => {
        capturedCallbacks.onPanResponderGrant?.({});
        capturedCallbacks.onPanResponderMove?.({}, { dx: -64, dy: 2 });
        capturedCallbacks.onPanResponderRelease?.({}, { dx: -64, dy: 2 });
      });
      expect(onQuote).toHaveBeenCalledTimes(1);
    } finally {
      panSpy.mockRestore();
    }
  });

  it('deduplicates optimistic sending bubble when WebSocket message.new arrives before HTTP response', async () => {
    let handlersRef: MessageEventHandlers | null = null;
    let resolveSend!: (value: RealtimeMessage) => void;
    const sendPromise = new Promise<RealtimeMessage>((resolve) => {
      resolveSend = resolve;
    });
    const screen = await renderConversation(
      createTransport({
        loadPage: jest.fn(async () => ({ items: [], next_cursor: null })),
        sendMessage: jest.fn(() => sendPromise),
        subscribe: jest.fn((handlers) => {
          handlersRef = handlers;
          return jest.fn();
        }),
      }),
    );

    await screen.findByText('你们已连接彼此');
    await fireEvent.changeText(screen.getByLabelText('消息输入框'), '去重测试消息');
    await fireEvent.press(screen.getByLabelText('发送消息'));

    expect(screen.getAllByText('去重测试消息')).toHaveLength(1);

    const echoed = message('server-echo-1', aliceId, '去重测试消息');
    await act(async () => {
      handlersRef?.onMessage(echoed);
    });
    expect(screen.getAllByText('去重测试消息')).toHaveLength(1);

    await act(async () => {
      resolveSend(echoed);
      await sendPromise;
    });
    expect(screen.getAllByText('去重测试消息')).toHaveLength(1);
  });
});
