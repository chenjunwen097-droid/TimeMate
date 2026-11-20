import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ProfileEditScreen from '@/app/profile/edit';

const mockUpdateProfile = jest.fn(async (changes: unknown) => changes);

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
    updateProfile: mockUpdateProfile,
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

describe('Profile editor', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('updates nickname, avatar, and optional gender', async () => {
    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <ProfileEditScreen />
      </SafeAreaProvider>,
    );

    await fireEvent.changeText(screen.getByLabelText('昵称'), '阿月');
    await fireEvent.press(screen.getByLabelText('头像 mint'));
    await fireEvent.press(screen.getByLabelText('性别 女生'));
    await fireEvent.press(screen.getByText('保存资料'));

    await waitFor(() =>
      expect(mockUpdateProfile).toHaveBeenCalledWith({
        nickname: '阿月',
        avatar_key: 'mint',
        gender: 'female',
      }),
    );
    expect(router.back).toHaveBeenCalled();
  });

  it('removes the duplicate blank option and keeps a clear non-disclosure choice', async () => {
    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <ProfileEditScreen />
      </SafeAreaProvider>,
    );

    expect(screen.queryByLabelText('性别 不填写')).toBeNull();
    await fireEvent.press(screen.getByLabelText('性别 不透露'));
    await fireEvent.press(screen.getByText('保存资料'));

    await waitFor(() =>
      expect(mockUpdateProfile).toHaveBeenCalledWith({
        nickname: '小满',
        avatar_key: 'peach',
        gender: 'prefer_not_to_say',
      }),
    );
  });
});
