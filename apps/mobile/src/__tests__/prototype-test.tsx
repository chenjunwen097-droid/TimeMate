import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Pressable, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import HomeScreen from '@/app/(tabs)/index';
import MessagesScreen from '@/app/(tabs)/messages';
import PrivateVentScreen from '@/app/private-vent';
import { PrototypeProvider, usePrototype } from '@/prototype/PrototypeContext';

jest.mock('expo-router', () => ({
  router: {
    back: jest.fn(),
    push: jest.fn(),
    replace: jest.fn(),
  },
}));

const healthyCheck = jest.fn().mockResolvedValue({
  status: 'ok',
  service: 'timemate-api',
  version: '0.1.0',
});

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
    const screen = await renderWithPrototype(<HomeScreen checkHealth={healthyCheck} />);

    expect(screen.getByText('今天过得怎么样？')).toBeTruthy();
    await fireEvent.press(screen.getByText('状态卡片'));

    expect(router.push).toHaveBeenCalledWith('/emotion/card');
  });

  it('routes MaMai messages to the private MaMai chat', async () => {
    const screen = await renderWithPrototype(<MessagesScreen />);

    await fireEvent.press(screen.getByText('麦麦帮你留了一段话'));

    expect(router.push).toHaveBeenCalledWith('/mamai');
  });

  it('keeps Private Vent free of dedicated safety controls', async () => {
    const screen = await renderWithPrototype(<PrivateVentScreen />);

    expect(screen.getByText('这里不用先考虑对方怎么想')).toBeTruthy();
    expect(screen.queryByText(/紧急/)).toBeNull();
    expect(screen.queryByText(/安全联系人/)).toBeNull();
  });

  it('publishes a new Status Card and archives it to Common Memories', async () => {
    function StatusHarness() {
      const { commonMemories, currentStatusCard, publishStatusCard } = usePrototype();
      return (
        <>
          <Text>{currentStatusCard.expiresAt}</Text>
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
    expect(screen.getByText('回忆 4')).toBeTruthy();
  });
});
