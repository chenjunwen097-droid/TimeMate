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
});
