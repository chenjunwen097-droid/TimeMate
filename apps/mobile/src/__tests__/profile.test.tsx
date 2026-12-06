import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ProfileScreen from '@/app/(tabs)/profile';

const mockLogout = jest.fn(async () => undefined);
const mockUnlinkCouple = jest.fn(async () => undefined);
let mockCoupleValue: Record<string, unknown> | null = {
  id: 'couple-1',
  partner: {
    id: 'partner-1',
    email: 'partner@example.com',
    nickname: '阿屿',
    avatar_key: 'sky',
    gender: 'male',
  },
  created_at: '2026-11-16T00:00:00Z',
};
let mockUserValue: Record<string, unknown> | null = {
  id: 'user-1',
  email: 'me@example.com',
  nickname: '小满',
  avatar_key: 'peach',
  gender: 'female',
  created_at: '2026-11-16T00:00:00Z',
};

jest.mock('@/auth/AuthContext', () => ({
  useAuth: () => ({
    user: mockUserValue,
    guestMode: !mockUserValue,
    logout: mockLogout,
  }),
}));

jest.mock('@/couples/CoupleContext', () => ({
  useCouple: () => ({
    couple: mockCoupleValue,
    unlinkCouple: mockUnlinkCouple,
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

describe('Profile screen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUserValue = {
      id: 'user-1',
      email: 'me@example.com',
      nickname: '小满',
      avatar_key: 'peach',
      gender: 'female',
      created_at: '2026-11-16T00:00:00Z',
    };
    mockCoupleValue = {
      id: 'couple-1',
      partner: {
        id: 'partner-1',
        email: 'partner@example.com',
        nickname: '阿屿',
        avatar_key: 'sky',
        gender: 'male',
      },
      created_at: '2026-11-16T00:00:00Z',
    };
  });

  it('shows the chosen nickname for the user and partner', async () => {
    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <ProfileScreen />
      </SafeAreaProvider>,
    );

    expect(screen.getByText('小满')).toBeTruthy();
    expect(screen.getByText('已和 阿屿 完成连接')).toBeTruthy();
    expect(screen.queryByText('晚晚')).toBeNull();
    expect(screen.getByText('麦麦守护与偏好')).toBeTruthy();
    expect(screen.queryByText('隐私与数据')).toBeNull();
    expect(screen.queryByText('通知偏好')).toBeNull();
    expect(screen.queryByText('语言')).toBeNull();

    await fireEvent.press(screen.getByLabelText('麦麦守护与偏好'));
    expect(router.push).toHaveBeenCalledWith('/profile/mamai-settings');

    await fireEvent.press(screen.getByLabelText('编辑个人资料'));
    expect(router.push).toHaveBeenCalledWith('/profile/edit');
  });

  it('requires confirmation before unlinking partner or logging out, and supports re-pairing when unpaired', async () => {
    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <ProfileScreen />
      </SafeAreaProvider>,
    );

    await fireEvent.press(screen.getByLabelText('解除伴侣绑定'));
    expect(screen.getByText('解除伴侣绑定？')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('确认解除'));
    await waitFor(() => expect(mockUnlinkCouple).toHaveBeenCalledTimes(1));

    await fireEvent.press(screen.getByText('退出登录'));
    expect(screen.getByText('退出登录？')).toBeTruthy();
    expect(mockLogout).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText('确认退出'));
    await waitFor(() => expect(mockLogout).toHaveBeenCalledTimes(1));
    expect(router.replace).toHaveBeenCalledWith('/login');

    mockCoupleValue = null;
    const unpairedScreen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <ProfileScreen />
      </SafeAreaProvider>,
    );
    expect(unpairedScreen.getByText('暂未与伴侣连接')).toBeTruthy();
    expect(unpairedScreen.queryByText(/双人书房/)).toBeNull();
    await fireEvent.press(unpairedScreen.getByLabelText('去配对伴侣'));
    expect(router.push).toHaveBeenCalledWith('/pairing?from=profile');
  });
});
