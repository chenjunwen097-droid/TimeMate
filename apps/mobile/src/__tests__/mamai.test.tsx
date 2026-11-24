import { act, fireEvent, render } from '@testing-library/react-native';
import { TextInput } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import MaMaiChatScreen, { resolveMaMaiVoiceCancel } from '@/app/mamai/index';
import { BilateralCommunicationModal } from '@/messages/components/BilateralCommunicationModal';
import { PrototypeProvider } from '@/prototype/PrototypeContext';

const mockRecorder = {
  prepareToRecordAsync: jest.fn(async () => undefined),
  record: jest.fn(),
  stop: jest.fn(async () => undefined),
  uri: 'file:///cache/mamai.m4a',
  currentTime: 2.0,
  getStatus: jest.fn(() => ({ durationMillis: 2000, fileSize: 2048 })),
  isRecording: false,
};

jest.mock('expo-audio', () => ({
  RecordingPresets: { HIGH_QUALITY: {} },
  useAudioRecorder: () => mockRecorder,
  AudioModule: {
    requestRecordingPermissionsAsync: jest.fn(async () => ({ granted: true })),
  },
  setAudioModeAsync: jest.fn(async () => undefined),
}));

jest.mock('expo-router', () => ({
  router: {
    back: jest.fn(),
    push: jest.fn(),
    replace: jest.fn(),
  },
}));

jest.mock('@/auth/AuthContext', () => ({
  useAuth: () => ({
    request: jest.fn(),
    user: { id: 'u1', email: 'a@example.com', nickname: '晚晚' },
  }),
}));

jest.mock('@/couples/CoupleContext', () => ({
  useCouple: () => ({
    couple: {
      id: 'c1',
      partner: { id: 'u2', nickname: '阿屿', avatar_key: 'sky' },
    },
  }),
}));

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

describe('MaMai chat composer', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('uses Doubao-style voice toggle without emoji or status actions', async () => {
    const focusSpy = jest.spyOn(TextInput.prototype, 'focus');
    const blurSpy = jest.spyOn(TextInput.prototype, 'blur');
    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <PrototypeProvider>
          <MaMaiChatScreen />
        </PrototypeProvider>
      </SafeAreaProvider>,
    );

    expect(screen.queryByLabelText('打开表情')).toBeNull();
    expect(screen.queryByLabelText('更多操作')).toBeNull();
    expect(screen.getByLabelText('切换语音输入')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('切换语音输入'));
    expect(screen.getByLabelText('按住说话')).toBeTruthy();
    expect(screen.getByLabelText('展开键盘')).toBeTruthy();

    focusSpy.mockClear();
    blurSpy.mockClear();
    jest.useFakeTimers();
    await fireEvent.press(screen.getByLabelText('展开键盘'));
    await act(async () => {
      jest.advanceTimersByTime(100);
    });
    jest.useRealTimers();
    expect(screen.getByLabelText('麦麦聊天输入').props.editable).toBe(true);
    expect(blurSpy).toHaveBeenCalled();
    expect(focusSpy).toHaveBeenCalled();
    focusSpy.mockRestore();
    blurSpy.mockRestore();

    await fireEvent.changeText(screen.getByLabelText('麦麦聊天输入'), '帮我理一理');
    await fireEvent.press(screen.getByLabelText('发送给麦麦'));
    expect(screen.getByText('帮我理一理')).toBeTruthy();
  });

  it('shows hold-to-send and swipe-up-to-cancel states in voice mode', async () => {
    jest.useFakeTimers();
    expect(resolveMaMaiVoiceCancel(-70)).toBe(true);
    expect(resolveMaMaiVoiceCancel(-20)).toBe(false);

    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <PrototypeProvider>
          <MaMaiChatScreen />
        </PrototypeProvider>
      </SafeAreaProvider>,
    );

    await fireEvent.press(screen.getByLabelText('切换语音输入'));
    const holdBar = screen.getByLabelText('按住说话');
    const touchHistory = {
      touchBank: [
        {
          touchActive: true,
          currentTimeStamp: 1,
          currentPageX: 200,
          currentPageY: 700,
          previousPageX: 200,
          previousPageY: 700,
        },
      ],
      numberActiveTouches: 1,
      indexOfSingleActiveTouch: 0,
      mostRecentTimeStamp: 1,
    };

    await fireEvent(holdBar, 'responderGrant', {
      nativeEvent: { touches: [{ pageX: 200, pageY: 700 }] },
      touchHistory,
    });
    await act(async () => {
      jest.advanceTimersByTime(100);
    });
    expect(screen.getByText('松手发送，上移取消')).toBeTruthy();

    await fireEvent(holdBar, 'responderMove', {
      nativeEvent: { touches: [{ pageX: 200, pageY: 620 }] },
      touchHistory: {
        ...touchHistory,
        touchBank: [
          {
            ...touchHistory.touchBank[0],
            currentTimeStamp: 2,
            currentPageY: 620,
          },
        ],
        mostRecentTimeStamp: 2,
      },
    });
    expect(screen.getByText('松开取消')).toBeTruthy();

    await fireEvent(holdBar, 'responderRelease', {
      nativeEvent: { touches: [] },
      touchHistory,
    });
    jest.useRealTimers();
  });
});

describe('BilateralCommunicationModal valence-aware relay', () => {
  const baseProps = {
    visible: true,
    onClose: jest.fn(),
    currentUserId: 'u-1',
    partnerName: '阿波',
    messages: [],
    onSendMessage: jest.fn(async () => undefined),
  };

  it('renders dynamic warm labels and direct-send hint for warm_or_neutral payload', async () => {
    const translateBilateral = jest.fn(async () => ({
      original: '我想你啦',
      emotion_detected: '这句话本身很温暖真诚，表达着你想靠近对方的心意',
      gentle_draft: '突然好想你呀，真希望能立刻抱抱你。',
      empathy_draft: '这会儿满脑子都是你，忙完了多聊会儿呀。',
      valence: 'warm_or_neutral' as const,
      gentle_label: '推荐版本一 · 更细腻温暖',
      empathy_label: '推荐版本二 · 更自然俏皮',
      can_send_original_directly: true,
    }));

    const screen = await render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 0, left: 0, right: 0, bottom: 0 },
        }}
      >
        <BilateralCommunicationModal
          {...baseProps}
          translateBilateral={translateBilateral}
        />
      </SafeAreaProvider>,
    );

    await fireEvent.changeText(screen.getByLabelText('双边沟通输入框'), '我想你啦');
    await fireEvent.press(screen.getByLabelText('请麦麦整理'));

    expect(await screen.findByText('推荐版本一 · 更细腻温暖')).toBeTruthy();
    expect(await screen.findByText('推荐版本二 · 更自然俏皮')).toBeTruthy();
    expect(
      await screen.findByText(
        '这句话本身已经很温暖，可以直接发送原话，或选一版更细腻的表达',
      ),
    ).toBeTruthy();
  });

  it('uses same-perspective warm fallback for affectionate draft when offline', async () => {
    const screen = await render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 0, left: 0, right: 0, bottom: 0 },
        }}
      >
        <BilateralCommunicationModal {...baseProps} />
      </SafeAreaProvider>,
    );

    await fireEvent.changeText(screen.getByLabelText('双边沟通输入框'), '我想你啦');
    await fireEvent.press(screen.getByLabelText('请麦麦整理'));

    expect(await screen.findByText('推荐版本一 · 更细腻温暖')).toBeTruthy();
    expect(
      await screen.findByText('突然好想你呀，真希望能立刻到你身边好好抱抱你。'),
    ).toBeTruthy();
    expect(screen.queryByText(/心里其实有点着急和委屈/)).toBeNull();
    expect(screen.queryByText(/听到你这么说/)).toBeNull();
  });

  it('uses de-escalation labels in offline fallback for harsh draft', async () => {
    const screen = await render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 0, left: 0, right: 0, bottom: 0 },
        }}
      >
        <BilateralCommunicationModal {...baseProps} />
      </SafeAreaProvider>,
    );

    await fireEvent.changeText(screen.getByLabelText('双边沟通输入框'), '你每次都这样烦死了');
    await fireEvent.press(screen.getByLabelText('请麦麦整理'));

    expect(await screen.findByText('推荐版本一 · 去刺留心意')).toBeTruthy();
    expect(await screen.findByText('推荐版本二 · 共情软着陆')).toBeTruthy();
  });
});
