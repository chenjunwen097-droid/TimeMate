import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Pressable, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import HomeScreen from '@/app/(tabs)/index';
import { PrototypeProvider, usePrototype } from '@/prototype/PrototypeContext';
import type { SharedStatusCardTransport } from '@/statusCards/types';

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

async function renderWithPrototype(component: React.ReactElement) {
  return await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <PrototypeProvider>{component}</PrototypeProvider>
    </SafeAreaProvider>,
  );
}

describe('TimeMate prototype', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('opens the Status Card flow from Home', async () => {
    const screen = await renderWithPrototype(<HomeScreen />);

    expect(screen.getByText('今天过得怎么样？')).toBeTruthy();
    await fireEvent.press(screen.getByText('写下此刻心情'));

    expect(router.push).toHaveBeenCalledWith('/emotion/card');
  });

  it('publishes a new Status Card and archives it to Common Memories', async () => {
    function StatusHarness() {
      const { commonMemories, currentStatusCard, publishStatusCard } = usePrototype();
      return (
        <>
          <Text>{currentStatusCard?.expiresAt ?? '无状态'}</Text>
          <Text>{`回忆 ${commonMemories.length}`}</Text>
          <Pressable accessibilityRole="button" onPress={publishStatusCard}>
            <Text>发布状态</Text>
          </Pressable>
        </>
      );
    }

    const screen = await renderWithPrototype(<StatusHarness />);
    await fireEvent.press(screen.getByText('发布状态'));

    await waitFor(() => expect(screen.getByText('48 小时后')).toBeTruthy());
    // 初始回忆 6 条（3 条原有 + 3 条情感胶囊演示胶囊）+ 新发布 1 条 = 7。
    expect(screen.getByText('回忆 7')).toBeTruthy();
  });

  it('loads, refreshes, and publishes Status Cards through the shared transport', async () => {
    const partnerCard = {
      id: 'status-partner-remote',
      owner_id: 'partner-user',
      owner_name: '伴侣',
      owner_avatar_key: 'sky',
      emotion: 'tired' as const,
      note: '今天的会议有点长。',
      has_photo: false,
      published_at: '2026-11-16T09:00:00Z',
      expires_at: '2099-11-18T09:00:00Z',
    };
    const myCard = {
      ...partnerCard,
      id: 'status-mine-remote',
      owner_id: 'my-user',
      owner_name: '我',
      owner_avatar_key: 'mint',
      emotion: 'calm' as const,
      note: '现在准备休息了。',
    };
    const transport: SharedStatusCardTransport = {
      load: jest.fn().mockResolvedValue({
        mine: myCard,
        partner: partnerCard,
        memories: [myCard, partnerCard],
      }),
      publish: jest.fn().mockResolvedValue({
        ...myCard,
        id: 'status-published',
        note: '新发布的状态。',
      }),
      removeMemory: jest.fn().mockResolvedValue(undefined),
    };

    function SharedStatusHarness() {
      const {
        currentStatusCard,
        partnerStatusCard,
        publishStatusCard,
        statusSyncState,
      } = usePrototype();
      return (
        <>
          <Text>{currentStatusCard?.note ?? '无我的状态'}</Text>
          <Text>{partnerStatusCard?.note ?? '无伴侣状态'}</Text>
          <Text>{statusSyncState}</Text>
          <Pressable accessibilityRole="button" onPress={() => void publishStatusCard()}>
            <Text>发布共享状态</Text>
          </Pressable>
        </>
      );
    }

    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <PrototypeProvider statusSync={transport}>
          <SharedStatusHarness />
        </PrototypeProvider>
      </SafeAreaProvider>,
    );

    expect(await screen.findByText('现在准备休息了。')).toBeTruthy();
    expect(screen.getByText('今天的会议有点长。')).toBeTruthy();
    expect(screen.getByText('ready')).toBeTruthy();

    await fireEvent.press(screen.getByText('发布共享状态'));

    await waitFor(() => expect(transport.publish).toHaveBeenCalledTimes(1));
    expect(transport.publish).toHaveBeenCalledWith({
      emotion: 'missing',
      note: '今天有点想你，希望很快一起看一次日落。',
      has_photo: false,
      photo_object_key: null,
    });
  });
});
