import { fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ImmersiveRoomScreen } from '@/room/ImmersiveRoomScreen';
import { resolveRoomScene, ROOM_SCENE_META } from '@/room/roomConfig';
import {
  resolveMeshInteraction,
  ROOM_STATION_ORDER,
  ROOM_STATIONS,
  softClampAngle,
} from '@/room/roomStations';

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

describe('3D Immersive Room Camera Graph, Diurnal Atmospheres & Sanctuary UI', () => {
  it('resolves auto atmosphere across all four diurnal slots and manual rainy_night', () => {
    expect(resolveRoomScene('auto', new Date(2026, 10, 26, 7, 30))).toBe('morning_glow');
    expect(resolveRoomScene('auto', new Date(2026, 10, 26, 13, 0))).toBe('sunny_afternoon');
    expect(resolveRoomScene('auto', new Date(2026, 10, 26, 18, 15))).toBe('sunset_blush');
    expect(resolveRoomScene('auto', new Date(2026, 10, 26, 22, 0))).toBe('warm_lamp');
    expect(resolveRoomScene('rainy_night', new Date(2026, 10, 26, 12, 0))).toBe('rainy_night');
    expect(ROOM_SCENE_META.sunny_afternoon.lampLit).toBe(false);
    expect(ROOM_SCENE_META.rainy_night.hasRain).toBe(true);
  });

  it('configures portrait-first vFOV=52° across all 7 stations with 360° center look-around', () => {
    expect(ROOM_STATION_ORDER).toEqual([
      'center',
      'desk',
      'bookshelf',
      'photowall',
      'sofa',
      'bed',
      'door',
    ]);
    expect(ROOM_STATIONS.center.yawLimitDeg).toBeNull();
    for (const id of ROOM_STATION_ORDER) {
      expect(ROOM_STATIONS[id].fov).toBe(52);
    }
    expect(softClampAngle(1.0, -0.5, 0.5)).toBeGreaterThan(0.5);
    expect(softClampAngle(1.0, -0.5, 0.5)).toBeLessThan(0.6);
  });

  it('maps glTF hero & architectural mesh names to stations and diegetic actions', () => {
    expect(resolveMeshInteraction(['Hero_AI02_GooseneckLamp'])).toEqual({
      station: 'desk',
      propAction: 'warm_lamp',
    });
    expect(resolveMeshInteraction(['Hero_AI05_FilmCanister'])).toEqual({
      station: 'desk',
      propAction: 'film_canister',
    });
    expect(resolveMeshInteraction(['PolaroidPhoto_04', 'Socket_Wall_Clip_04'])).toEqual({
      station: 'photowall',
      propAction: 'photo_wall',
      clipSlotIndex: 3,
    });
    expect(resolveMeshInteraction(['Hero_AI04_MaMai'])).toEqual({
      station: 'bookshelf',
      propAction: 'mamai_shelf',
    });
    expect(resolveMeshInteraction(['Hero_AI01_SleepingCat'])).toEqual({
      station: 'sofa',
    });
    expect(resolveMeshInteraction(['LIB02_AI_NeutralBed'])).toEqual({
      station: 'bed',
    });
    expect(resolveMeshInteraction(['Door_HandleLever'])).toEqual({
      station: 'door',
      propAction: 'entry_door',
    });
  });

  it('renders ImmersiveRoomScreen stations, contextual actions, and AtmosphereSheet without PrototypeSwitcher', async () => {
    const screen = await render(
      <SafeAreaProvider initialMetrics={INITIAL_METRICS}>
        <ImmersiveRoomScreen />
      </SafeAreaProvider>,
    );

    expect(screen.getByText('离开房间')).toBeTruthy();
    expect(screen.getByText('窗前书桌')).toBeTruthy();
    expect(screen.getByText('胡桃木书架')).toBeTruthy();
    expect(screen.getByText('晾片照片墙')).toBeTruthy();
    expect(screen.getByText('沙发与小猫')).toBeTruthy();
    expect(screen.getByText('休憩床铺')).toBeTruthy();
    expect(screen.getByText('玄关房门')).toBeTruthy();
    expect(screen.queryByLabelText('下一个原型方案')).toBeNull();

    await fireEvent.press(screen.getByText('窗前书桌'));
    expect(screen.getByText('退回全屋环视')).toBeTruthy();
    expect(screen.getByText('书桌暖灯共鸣')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('窗景与氛围'));
    expect(screen.getByText('窗景氛围与房间偏好')).toBeTruthy();
    expect(screen.getAllByText('晴空午后').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('雨夜窗景').length).toBeGreaterThanOrEqual(1);
  });
});
