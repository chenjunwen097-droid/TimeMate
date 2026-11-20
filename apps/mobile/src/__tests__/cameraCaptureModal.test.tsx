import { act, fireEvent, render, within } from '@testing-library/react-native';
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { CameraCaptureModal } from '@/messages/components/CameraCaptureModal';

const mockRecordAsync = jest.fn(
  () =>
    new Promise<{ uri: string }>((resolve) => {
      setTimeout(() => resolve({ uri: 'file:///cache/recorded.mp4' }), 25_000);
    }),
);
const mockStopRecording = jest.fn();
const mockTakePictureAsync = jest.fn(async () => ({
  uri: 'file:///cache/photo.jpg',
}));

jest.mock('expo-camera', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  const { View } =
    jest.requireActual<typeof import('react-native')>('react-native');
  return {
    CameraView: ReactActual.forwardRef(function MockCameraView(
      props: { onCameraReady?: () => void },
      ref: React.Ref<{
        recordAsync: typeof mockRecordAsync;
        stopRecording: typeof mockStopRecording;
        takePictureAsync: typeof mockTakePictureAsync;
      }>,
    ) {
      ReactActual.useImperativeHandle(ref, () => ({
        recordAsync: mockRecordAsync,
        stopRecording: mockStopRecording,
        takePictureAsync: mockTakePictureAsync,
      }));
      ReactActual.useEffect(() => {
        props.onCameraReady?.();
      }, [props]);
      return ReactActual.createElement(View, { testID: 'mock-camera-view' });
    }),
    useCameraPermissions: () => [
      { granted: true, canAskAgain: true },
      jest.fn(async () => ({ granted: true, canAskAgain: true })),
    ],
    useMicrophonePermissions: () => [
      { granted: true, canAskAgain: true },
      jest.fn(async () => ({ granted: true, canAskAgain: true })),
    ],
  };
});

jest.mock('expo-file-system', () => ({
  File: class {
    size = 4096;
  },
}));

jest.mock('expo-video', () => ({
  VideoView: () => null,
  useVideoPlayer: () => ({ loop: false, play: jest.fn() }),
}));

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

describe('CameraCaptureModal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('places close and flip buttons in the bottom bar and shows live timer and shutter progress while recording', async () => {
    jest.useFakeTimers();
    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <CameraCaptureModal visible onClose={jest.fn()} onCaptured={jest.fn()} />
      </SafeAreaProvider>,
    );

    const bottomBar = screen.getByLabelText('相机底部控制栏');
    expect(within(bottomBar).getByLabelText('关闭相机')).toBeTruthy();
    expect(within(bottomBar).getByLabelText('拍照或按住录像')).toBeTruthy();
    expect(within(bottomBar).getByLabelText('切换前后摄像头')).toBeTruthy();

    const shutter = within(bottomBar).getByLabelText('拍照或按住录像');
    await fireEvent(shutter, 'pressIn');
    await act(async () => {
      jest.advanceTimersByTime(500);
    });

    expect(
      within(bottomBar).getByLabelText('拍照或按住录像').props.accessibilityState
        ?.disabled,
    ).not.toBe(true);

    await act(async () => {
      jest.advanceTimersByTime(2000);
    });

    expect(screen.getByText('2s / 20s')).toBeTruthy();
    const progressRing = screen.getByLabelText('录像进度');
    expect(progressRing.props.accessibilityValue).toEqual({
      min: 0,
      max: 20,
      now: 2,
    });

    await fireEvent(shutter, 'pressOut');
    jest.useRealTimers();
  });
});
