import { fireEvent, render } from '@testing-library/react-native';
import { router } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ProfileScreen from '@/app/(tabs)/profile';

jest.mock('@/auth/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'user-1',
      email: 'me@example.com',
      nickname: '小满',
      avatar_key: 'peach',
      gender: 'female',
      created_at: '2026-11-16T00:00:00Z',
    },
    logout: jest.fn(),
  }),
}));

jest.mock('@/couples/CoupleContext', () => ({
  useCouple: () => ({
    couple: {
      id: 'couple-1',
      partner: {
        id: 'partner-1',
        email: 'partner@example.com',
        nickname: '阿屿',
        avatar_key: 'sky',
        gender: 'male',
      },
      created_at: '2026-11-16T00:00:00Z',
    },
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

describe('Profile names', () => {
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

    await fireEvent.press(screen.getByLabelText('麦麦守护与偏好'));
    expect(router.push).toHaveBeenCalledWith('/profile/mamai-settings');

    await fireEvent.press(screen.getByLabelText('编辑个人资料'));
    expect(router.push).toHaveBeenCalledWith('/profile/edit');
  });
});
