import { act, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import HomeScreen from '@/app/(tabs)/index';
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

async function renderHome(checkHealth: jest.Mock) {
  return await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <PrototypeProvider>
        <HomeScreen checkHealth={checkHealth} />
      </PrototypeProvider>
    </SafeAreaProvider>,
  );
}

describe('Home backend health', () => {
  it('moves from loading to healthy after the API responds', async () => {
    let resolveHealth: (value: { status: string; service: string; version: string }) => void =
      () => {};
    const checkHealth = jest.fn(
      () =>
        new Promise<{ status: string; service: string; version: string }>((resolve) => {
          resolveHealth = resolve;
        }),
    );
    const screen = await renderHome(checkHealth);

    expect(screen.getByText('连接中')).toBeTruthy();

    await act(async () => {
      resolveHealth({ status: 'ok', service: 'timemate-api', version: '0.1.0' });
    });

    expect(await screen.findByText('API 正常')).toBeTruthy();
  });

  it('shows an unavailable state when the API cannot be reached', async () => {
    const checkHealth = jest.fn().mockRejectedValue(new Error('network unavailable'));
    const screen = await renderHome(checkHealth);

    await waitFor(() => expect(screen.getByText('服务不可用')).toBeTruthy());
  });
});
