import {
  fireEvent,
  render,
  waitFor,
} from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import CommonMemoriesScreen from '@/app/memories';
import type {
  CommonMemoryTransport,
  SharedCommonMemory,
} from '@/commonMemories/types';
import { PrototypeProvider } from '@/prototype/PrototypeContext';

const mockMemoryVoicePlayer = {
  pause: jest.fn(),
  play: jest.fn(),
  replace: jest.fn(),
};

jest.mock('expo-audio', () => ({
  useAudioPlayer: () => mockMemoryVoicePlayer,
  useAudioPlayerStatus: () => ({
    currentTime: 0,
    didJustFinish: false,
    duration: 5,
    playing: false,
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

const statusMemory: SharedCommonMemory = {
  id: 'status:status-1',
  source_id: 'status-1',
  kind: 'status',
  title: '阿梨的状态',
  body: '今天状态不错。',
  owner_id: 'alice',
  owner_name: '阿梨',
  owner_avatar_key: 'lavender',
  created_at: '2026-11-16T10:00:00Z',
  favorite: false,
  has_photo: false,
  media: null,
};

const capsuleMemory: SharedCommonMemory = {
  id: 'capsule:capsule-1',
  source_id: 'capsule-1',
  kind: 'capsule',
  title: '小柏的情感胶囊',
  body: '晚上想和你聊会儿天。',
  owner_id: 'bob',
  owner_name: '小柏',
  owner_avatar_key: 'sky',
  created_at: '2026-11-16T11:00:00Z',
  favorite: false,
  has_photo: false,
  media: null,
};

const favoriteMemory: SharedCommonMemory = {
  id: 'message:message-1',
  source_id: 'message-1',
  kind: 'message',
  title: '你们收藏的一句话',
  body: '知道你在就很好。',
  owner_id: 'alice',
  owner_name: '阿梨',
  owner_avatar_key: 'lavender',
  created_at: '2026-11-16T12:00:00Z',
  favorite: true,
  has_photo: false,
  media: null,
};

function memoryTransport(): CommonMemoryTransport {
  return {
    load: jest.fn().mockResolvedValue({
      items: [favoriteMemory, capsuleMemory, statusMemory],
    }),
    setFavorite: jest.fn(),
    remove: jest.fn(),
  };
}

describe('Common Memories', () => {
  it('shows newest shared artifacts and filters by status, capsule, and favorite', async () => {
    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <PrototypeProvider memorySync={memoryTransport()}>
          <CommonMemoriesScreen />
        </PrototypeProvider>
      </SafeAreaProvider>,
    );

    expect(await screen.findByText('你们收藏的一句话')).toBeTruthy();
    expect(screen.getByText('小柏的情感胶囊')).toBeTruthy();
    expect(screen.getByText('阿梨的状态')).toBeTruthy();

    await fireEvent.press(screen.getAllByText('状态卡片')[0]);
    expect(screen.getByText('阿梨的状态')).toBeTruthy();
    expect(screen.queryByText('小柏的情感胶囊')).toBeNull();
    expect(screen.queryByText('你们收藏的一句话')).toBeNull();

    await fireEvent.press(screen.getAllByText('情感胶囊')[0]);
    expect(screen.getByText('小柏的情感胶囊')).toBeTruthy();
    expect(screen.queryByText('阿梨的状态')).toBeNull();

    await fireEvent.press(screen.getByText('收藏'));
    expect(screen.getByText('你们收藏的一句话')).toBeTruthy();
    expect(screen.queryByText('小柏的情感胶囊')).toBeNull();
  });

  it('favorites a memory through the shared transport', async () => {
    const transport = memoryTransport();
    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <PrototypeProvider memorySync={transport}>
          <CommonMemoriesScreen />
        </PrototypeProvider>
      </SafeAreaProvider>,
    );

    await fireEvent.press(
      await screen.findByLabelText('收藏小柏的情感胶囊'),
    );

    await waitFor(() =>
      expect(transport.setFavorite).toHaveBeenCalledWith(
        'capsule',
        'capsule-1',
        true,
      ),
    );
  });

  it('keeps every filter pill at one fixed height before and after selection', async () => {
    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <PrototypeProvider memorySync={memoryTransport()}>
          <CommonMemoriesScreen />
        </PrototypeProvider>
      </SafeAreaProvider>,
    );
    await screen.findByText('小柏的情感胶囊');

    const filters = [
      'memory-filter-all',
      'memory-filter-status',
      'memory-filter-capsule',
      'memory-filter-favorite',
    ];
    filters.forEach((testId) => {
      expect(StyleSheet.flatten(screen.getByTestId(testId).props.style).height).toBe(40);
    });

    await fireEvent.press(screen.getByTestId('memory-filter-favorite'));

    filters.forEach((testId) => {
      expect(StyleSheet.flatten(screen.getByTestId(testId).props.style).height).toBe(40);
    });
  });

  it('confirms before removing a shared memory', async () => {
    const transport = memoryTransport();
    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <PrototypeProvider memorySync={transport}>
          <CommonMemoriesScreen />
        </PrototypeProvider>
      </SafeAreaProvider>,
    );

    await fireEvent.press(
      await screen.findByLabelText('移除小柏的情感胶囊'),
    );
    expect(transport.remove).not.toHaveBeenCalled();
    expect(screen.getByText('确认移除这条共同回忆？')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('确认移除'));

    await waitFor(() =>
      expect(transport.remove).toHaveBeenCalledWith('capsule', 'capsule-1'),
    );
  });

  it('renders status card photos and message attachment previews', async () => {
    const activePartnerCard = {
      id: 'active-partner-1',
      owner_id: 'bob',
      owner_name: '小柏',
      owner_avatar_key: 'sky' as const,
      emotion: 'calm' as const,
      note: '正在看夕阳',
      has_photo: true,
      photo_url: 'http://media.test/download/active.jpg',
      published_at: '2026-11-16T10:00:00Z',
      expires_at: '2099-11-18T10:00:00Z',
    };
    const items: SharedCommonMemory[] = [
      {
        ...statusMemory,
        id: 'status:status-photo',
        source_id: 'status-photo',
        has_photo: true,
        media: { url: 'http://media.test/download/status.jpg' },
      },
      {
        id: 'message:img-1',
        source_id: 'img-1',
        kind: 'message',
        title: '你们收藏的图片',
        body: '1000117608.jpg',
        owner_id: 'alice',
        owner_name: '阿梨',
        owner_avatar_key: 'lavender',
        created_at: '2026-11-16T13:00:00Z',
        favorite: true,
        has_photo: false,
        media: {
          url: 'http://media.test/download/chat.jpg',
          content_type: 'image/jpeg',
          file_name: '1000117608.jpg',
        },
      },
      {
        id: 'message:vid-1',
        source_id: 'vid-1',
        kind: 'message',
        title: '你们收藏的视频',
        body: '',
        owner_id: 'bob',
        owner_name: '小柏',
        owner_avatar_key: 'sky',
        created_at: '2026-11-16T14:00:00Z',
        favorite: true,
        has_photo: false,
        media: {
          url: 'http://media.test/download/clip.mp4',
          content_type: 'video/mp4',
          file_name: 'clip.mp4',
          duration_ms: 8000,
        },
      },
      {
        id: 'message:voice-1',
        source_id: 'voice-1',
        kind: 'message',
        title: '你们收藏的语音',
        body: '',
        owner_id: 'alice',
        owner_name: '阿梨',
        owner_avatar_key: 'lavender',
        created_at: '2026-11-16T15:00:00Z',
        favorite: true,
        has_photo: false,
        media: {
          url: 'http://media.test/download/voice.m4a',
          content_type: 'audio/mp4',
          duration_ms: 5000,
        },
      },
      {
        id: 'message:file-1',
        source_id: 'file-1',
        kind: 'message',
        title: '你们收藏的文件',
        body: 'plan.pdf',
        owner_id: 'bob',
        owner_name: '小柏',
        owner_avatar_key: 'sky',
        created_at: '2026-11-16T16:00:00Z',
        favorite: true,
        has_photo: false,
        media: {
          url: 'http://media.test/download/plan.pdf',
          content_type: 'application/pdf',
          file_name: 'plan.pdf',
          size_bytes: 2048,
        },
      },
    ];
    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <PrototypeProvider
          useFixtureStatusCards={false}
          statusSync={{
            load: jest.fn().mockResolvedValue({
              mine: null,
              partner: activePartnerCard,
              memories: [],
            }),
            publish: jest.fn(),
            removeMemory: jest.fn(),
          }}
          memorySync={{
            load: jest.fn().mockResolvedValue({ items }),
            setFavorite: jest.fn(),
            remove: jest.fn(),
          }}
        >
          <CommonMemoriesScreen />
        </PrototypeProvider>
      </SafeAreaProvider>,
    );

    const statusPhoto = await screen.findByLabelText('阿梨的状态照片');
    expect(statusPhoto.props.source).toEqual({
      uri: 'http://media.test/download/status.jpg',
    });

    expect(screen.queryByLabelText('小柏的当前状态照片')).toBeNull();
    expect(screen.queryByText('正在看夕阳')).toBeNull();
    expect(screen.queryByText('现在还没有共享状态')).toBeNull();
    expect(screen.queryByText('1000117608.jpg')).toBeNull();

    const imagePreview = screen.getByLabelText('你们收藏的图片预览');
    expect(imagePreview.props.source).toEqual({
      uri: 'http://media.test/download/chat.jpg',
    });

    expect(screen.getByLabelText('你们收藏的视频预览')).toBeTruthy();
    expect(screen.getByText('clip.mp4')).toBeTruthy();
    expect(screen.getByText('8 秒')).toBeTruthy();

    expect(screen.getByLabelText('你们收藏的语音预览')).toBeTruthy();
    expect(screen.getByText('语音 5 秒')).toBeTruthy();

    expect(screen.getByLabelText('你们收藏的文件预览')).toBeTruthy();
    expect(screen.getAllByText('plan.pdf').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('2 KB')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('查看阿梨的状态详情'));
    expect(await screen.findByLabelText('状态卡片详情弹窗')).toBeTruthy();
    expect(screen.getByText('来自阿梨')).toBeTruthy();
    expect(screen.getByLabelText('状态卡片大图').props.resizeMode).toBe('contain');
    await fireEvent.press(screen.getByLabelText('关闭状态卡片'));
    expect(screen.queryByLabelText('状态卡片详情弹窗')).toBeNull();

    await fireEvent.press(screen.getByLabelText('放大查看你们收藏的图片'));
    expect(await screen.findByLabelText('聊天图片相框弹窗')).toBeTruthy();
    expect(screen.getByLabelText('相框放大图片')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('关闭相框'));
    expect(screen.queryByLabelText('聊天图片相框弹窗')).toBeNull();

    await fireEvent.press(screen.getByLabelText('你们收藏的语音预览'));
    expect(mockMemoryVoicePlayer.replace).toHaveBeenCalledWith(
      'http://media.test/download/voice.m4a',
    );
    expect(mockMemoryVoicePlayer.play).toHaveBeenCalled();
  });

  it('plays voice audio attached to a shared emotion capsule memory', async () => {
    const capsuleWithAudio: SharedCommonMemory = {
      ...capsuleMemory,
      media: {
        url: 'http://media.test/download/capsule-voice.m4a',
        content_type: 'audio/mp4',
        duration_ms: 9000,
      },
    };
    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <PrototypeProvider
          memorySync={{
            load: jest.fn().mockResolvedValue({ items: [capsuleWithAudio] }),
            setFavorite: jest.fn(),
            remove: jest.fn(),
          }}
        >
          <CommonMemoriesScreen />
        </PrototypeProvider>
      </SafeAreaProvider>,
    );

    await fireEvent.press(await screen.findByLabelText('播放小柏的情感胶囊原声'));
    expect(mockMemoryVoicePlayer.replace).toHaveBeenCalledWith(
      'http://media.test/download/capsule-voice.m4a',
    );
    expect(mockMemoryVoicePlayer.play).toHaveBeenCalled();
  });
});
