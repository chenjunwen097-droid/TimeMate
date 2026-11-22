import { fireEvent, render, waitFor } from '@testing-library/react-native';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { uploadAvatarImage } from '@/api/avatar';
import ProfileEditScreen from '@/app/profile/edit';
import type { ProfileChanges } from '@/auth/types';

const mockUpdateProfile = jest.fn(async (_changes: ProfileChanges) => undefined);
const mockRequest = jest.fn();
let mockUser: {
  id: string;
  email: string;
  nickname: string;
  avatar_key: 'peach' | 'lavender' | 'mint' | 'sky' | 'sun' | 'rose';
  avatar_url: string | null;
  gender: 'female' | 'male' | 'non_binary' | 'prefer_not_to_say' | null;
  created_at: string;
};

jest.mock('expo-router', () => ({
  router: {
    back: jest.fn(),
    push: jest.fn(),
    replace: jest.fn(),
  },
}));

jest.mock('expo-image-picker', () => ({
  MediaTypeOptions: { Images: 'Images' },
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchImageLibraryAsync: jest.fn(async () => ({
    canceled: false,
    assets: [
      {
        uri: 'file:///cache/picked-avatar.jpg',
        mimeType: 'image/jpeg',
        fileSize: 2048,
        fileName: 'avatar.jpg',
      },
    ],
  })),
}));

jest.mock('@/api/avatar', () => ({
  uploadAvatarImage: jest.fn(async () => 'avatars/user-1/custom-pic.jpg'),
}));

jest.mock('@/auth/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser,
    request: mockRequest,
    updateProfile: mockUpdateProfile,
  }),
}));

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

describe('Custom Avatar Upload in ProfileEditScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUser = {
      id: 'user-1',
      email: 'me@example.com',
      nickname: '小满',
      avatar_key: 'peach',
      avatar_url: null,
      gender: 'female',
      created_at: '2026-11-20T00:00:00Z',
    };
  });

  it('picks a 1:1 album image, uploads it, and submits avatar_object_key', async () => {
    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <ProfileEditScreen />
      </SafeAreaProvider>,
    );

    await fireEvent.press(screen.getByLabelText('从相册上传头像'));

    await waitFor(() =>
      expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledWith({
        mediaTypes: 'Images',
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      }),
    );
    expect(uploadAvatarImage).toHaveBeenCalledWith(mockRequest, {
      uri: 'file:///cache/picked-avatar.jpg',
      contentType: 'image/jpeg',
      sizeBytes: 2048,
      fileName: 'avatar.jpg',
    });

    await fireEvent.press(screen.getByText('保存资料'));

    await waitFor(() =>
      expect(mockUpdateProfile).toHaveBeenCalledWith({
        nickname: '小满',
        avatar_key: 'peach',
        gender: 'female',
        avatar_object_key: 'avatars/user-1/custom-pic.jpg',
      }),
    );
    expect(router.back).toHaveBeenCalled();
  });

  it('allows clearing a custom avatar back to preset icon (avatar_object_key: null)', async () => {
    mockUser = {
      ...mockUser,
      avatar_url: 'https://cdn.example/avatars/user-1/existing.jpg',
    };

    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <ProfileEditScreen />
      </SafeAreaProvider>,
    );

    await fireEvent.press(screen.getByLabelText('恢复默认图标'));
    expect(screen.queryByLabelText('恢复默认图标')).toBeNull();

    await fireEvent.press(screen.getByLabelText('头像 mint'));
    await fireEvent.press(screen.getByText('保存资料'));

    await waitFor(() =>
      expect(mockUpdateProfile).toHaveBeenCalledWith({
        nickname: '小满',
        avatar_key: 'mint',
        gender: 'female',
        avatar_object_key: null,
      }),
    );
  });
});
