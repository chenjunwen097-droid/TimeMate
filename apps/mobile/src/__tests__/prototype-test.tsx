import { fireEvent, render } from '@testing-library/react-native';
import { router } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import HomeScreen from '@/app/(tabs)/index';
import PrivateVentScreen from '@/app/private-vent';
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

  it('opens the Emotion Card flow from Home', async () => {
    const screen = await renderWithPrototype(<HomeScreen />);

    expect(screen.getByText('今天过得怎么样？')).toBeTruthy();
    fireEvent.press(screen.getByText('情绪卡片'));

    expect(router.push).toHaveBeenCalledWith('/emotion/card');
  });

  it('keeps Private Vent free of dedicated safety controls', async () => {
    const screen = await renderWithPrototype(<PrivateVentScreen />);

    expect(screen.getByText('这里不用先考虑对方怎么想')).toBeTruthy();
    expect(screen.queryByText(/紧急/)).toBeNull();
    expect(screen.queryByText(/安全联系人/)).toBeNull();
  });
});
