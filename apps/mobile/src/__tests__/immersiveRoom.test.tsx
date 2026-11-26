import { fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ImmersiveRoomScreen } from '@/room/ImmersiveRoomScreen';
import { resolveRoomScene, ROOM_HOTSPOTS, ROOM_SCENE_META } from '@/room/roomConfig';

const INITIAL_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

jest.mock('expo-router', () => ({
  router: {
    back: jest.fn(),
    push: jest.fn(),
  },
}));

jest.mock('@/auth/AuthContext', () => ({
  useAuth: () => ({
    status: 'guest',
    accessToken: null,
    request: jest.fn(),
    user: null,
  }),
}));

describe('Immersive Room time-of-day scene resolution & rendering', () => {
  it('resolves auto atmosphere across all four diurnal slots', () => {
    expect(resolveRoomScene('auto', new Date(2026, 10, 26, 7, 30))).toBe('morning_glow');
    expect(resolveRoomScene('auto', new Date(2026, 10, 26, 13, 0))).toBe('sunny_afternoon');
    expect(resolveRoomScene('auto', new Date(2026, 10, 26, 18, 15))).toBe('sunset_blush');
    expect(resolveRoomScene('auto', new Date(2026, 10, 26, 22, 0))).toBe('warm_lamp');
    expect(resolveRoomScene('auto', new Date(2026, 10, 26, 3, 0))).toBe('warm_lamp');
  });

  it('respects explicit manual scene overrides including rainy_night', () => {
    expect(resolveRoomScene('rainy_night', new Date(2026, 10, 26, 12, 0))).toBe('rainy_night');
    expect(resolveRoomScene('sunset_blush', new Date(2026, 10, 26, 9, 0))).toBe('sunset_blush');
    expect(ROOM_SCENE_META.sunny_afternoon.lampLit).toBe(false);
    expect(ROOM_SCENE_META.sunny_afternoon.hasClouds).toBe(true);
    expect(ROOM_SCENE_META.rainy_night.hasRain).toBe(true);
  });

  it('renders ImmersiveRoomScreen with all 6 spatial hotspots and opens atmosphere sheet', async () => {
    const screen = await render(
      <SafeAreaProvider initialMetrics={INITIAL_METRICS}>
        <ImmersiveRoomScreen />
      </SafeAreaProvider>,
    );
    expect(ROOM_HOTSPOTS).toHaveLength(6);
    expect(screen.getByText('离开房间')).toBeTruthy();
    expect(screen.getByText('晾片照片墙')).toBeTruthy();
    expect(screen.getByText('胶片暗盒')).toBeTruthy();

    await fireEvent.press(screen.getByText('窗景与氛围'));
    expect(screen.getByText('窗景氛围与房间偏好')).toBeTruthy();
    expect(screen.getAllByText('晴空午后').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('红晕晚霞').length).toBeGreaterThanOrEqual(1);
  });
});
