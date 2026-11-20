import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Pressable, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import CardPreviewScreen from '@/app/emotion/card-preview';
import { PrototypeProvider, usePrototype } from '@/prototype/PrototypeContext';

jest.mock('expo-router', () => ({
  router: {
    back: jest.fn(),
    push: jest.fn(),
    replace: jest.fn(),
  },
}));

jest.mock('@/auth/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'user-1',
      email: 'me@example.com',
      nickname: '小汶',
      avatar_key: 'mint',
      gender: 'male',
    },
  }),
}));

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

describe('Status publication navigation', () => {
  it('returns to Home and resets draft state after a successful publish', async () => {
    function PreviewHarness() {
      const {
        cardNote,
        setCardNote,
        setStatusPhotoObjectKey,
        setStatusPhotoSelected,
        setStatusPhotoUri,
        statusPhotoObjectKey,
        statusPhotoSelected,
        statusPhotoUri,
      } = usePrototype();
      return (
        <>
          <Text accessibilityLabel="卡片草稿状态">
            {`${cardNote}|${statusPhotoSelected}|${statusPhotoUri}|${statusPhotoObjectKey}`}
          </Text>
          <Pressable
            accessibilityLabel="填写状态草稿"
            accessibilityRole="button"
            onPress={() => {
              setCardNote('准备发布的状态');
              setStatusPhotoSelected(true);
              setStatusPhotoUri('file:///cache/status.jpg');
              setStatusPhotoObjectKey('shared/status.jpg');
            }}
          >
            <Text>填写状态草稿</Text>
          </Pressable>
          <CardPreviewScreen />
        </>
      );
    }

    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <PrototypeProvider
          statusSync={{
            load: jest.fn().mockResolvedValue({
              mine: null,
              partner: null,
              memories: [],
            }),
            publish: jest.fn().mockResolvedValue({
              id: 'status-new',
              owner_id: 'user-1',
              owner_name: '小汶',
              owner_avatar_key: 'mint',
              emotion: 'missing',
              note: '准备发布的状态',
              has_photo: true,
              photo_object_key: 'shared/status.jpg',
              photo_url: null,
              published_at: '2026-11-17T10:00:00Z',
              expires_at: '2099-11-19T10:00:00Z',
            }),
            removeMemory: jest.fn(),
          }}
          useFixtureStatusCards={false}
        >
          <PreviewHarness />
        </PrototypeProvider>
      </SafeAreaProvider>,
    );

    await fireEvent.press(screen.getByLabelText('填写状态草稿'));
    await fireEvent.press(screen.getByText('发布新状态'));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/'));
    expect(screen.getByLabelText('卡片草稿状态').props.children).toBe(
      '|false|null|null',
    );
  });
});
