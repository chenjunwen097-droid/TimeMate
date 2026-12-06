import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { DeviceEventEmitter, Dimensions, Keyboard, StyleSheet, TextInput } from 'react-native';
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
    expect(blurSpy).toHaveBeenCalled();
    expect(screen.getByLabelText('按住说话')).toBeTruthy();
    expect(screen.getByLabelText('展开键盘')).toBeTruthy();

    focusSpy.mockClear();
    blurSpy.mockClear();
    await fireEvent.press(screen.getByLabelText('展开键盘'));
    expect(screen.getByLabelText('麦麦聊天输入').props.editable).toBe(true);
    expect(focusSpy).toHaveBeenCalled();
    focusSpy.mockRestore();
    blurSpy.mockRestore();

    await fireEvent.changeText(screen.getByLabelText('麦麦聊天输入'), '帮我理一理');
    await fireEvent.press(screen.getByLabelText('发送给麦麦'));
    expect(screen.getByText('帮我理一理')).toBeTruthy();
  });

  it('keeps constant composerDock bottom padding when keyboard shows and dismisses on list tap', async () => {
    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <PrototypeProvider>
          <MaMaiChatScreen />
        </PrototypeProvider>
      </SafeAreaProvider>,
    );

    const dock = screen.getByTestId('mamai-composer-dock');
    expect(StyleSheet.flatten(dock.props.style).paddingBottom).toBe(34);

    await act(async () => {
      DeviceEventEmitter.emit('keyboardDidShow', { endCoordinates: { height: 300 } });
    });
    expect(StyleSheet.flatten(screen.getByTestId('mamai-composer-dock').props.style).paddingBottom).toBe(34);

    await fireEvent.press(screen.getByLabelText('切换语音输入'));
    expect(screen.getByLabelText('按住说话')).toBeTruthy();
    const list = screen.getByTestId('mamai-chat-list');
    // Scrolling in voice mode keeps voice bar active
    await fireEvent(list, 'scrollBeginDrag');
    expect(screen.getByLabelText('按住说话')).toBeTruthy();

    await fireEvent(list, 'touchStart', { nativeEvent: { pageX: 120, pageY: 200 } });
    await fireEvent(list, 'touchEnd', { nativeEvent: { pageX: 120, pageY: 200 } });
    expect(screen.queryByLabelText('按住说话')).toBeNull();

    // Focusing input enters keyboard mode; scrollBeginDrag dismisses keyboard to none
    const dismissSpy = jest.spyOn(Keyboard, 'dismiss');
    const blurSpy = jest.spyOn(TextInput.prototype, 'blur');
    await fireEvent(screen.getByLabelText('麦麦聊天输入'), 'focus');
    dismissSpy.mockClear();
    blurSpy.mockClear();
    await fireEvent(list, 'scrollBeginDrag');
    expect(dismissSpy).toHaveBeenCalled();
    expect(blurSpy).toHaveBeenCalled();
    dismissSpy.mockRestore();
    blurSpy.mockRestore();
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

  it('unifies composer without placeholder, keeps 44px relay button, constant paddingBottom, and preserves 3-zone voice coaching', async () => {
    jest.useFakeTimers();
    const blurSpy = jest.spyOn(TextInput.prototype, 'blur');
    const focusSpy = jest.spyOn(TextInput.prototype, 'focus');
    const voiceRecorder = {
      requestPermission: jest.fn(async () => true),
      start: jest.fn(async () => undefined),
      stop: jest.fn(async () => ({
        uri: 'file:///bilateral.m4a',
        duration_ms: 1400,
        content_type: 'audio/mp4' as const,
        size_bytes: 2048,
      })),
      cancel: jest.fn(async () => undefined),
      discard: jest.fn(async () => undefined),
      getStatus: jest.fn(() => ({ duration_ms: 1400, metering: -15 })),
    };
    const speechToTextTransport = {
      transcribe: jest.fn(async () => ({
        transcript: '你今天都没怎么回我消息',
        vocal_emotion: 'sad',
      })),
    };
    const translateBilateral = jest.fn(async (text: string) => ({
      original: text,
      emotion_detected: '听出来有点失落，想被认真回应',
      gentle_draft: '我今天有点想你，忙完方便时回我一下好吗？',
      empathy_draft: '知道你忙，不过我心里有点挂念你。',
      valence: 'tense_or_hurt' as const,
      gentle_label: '推荐版本一 · 去刺留心意',
      empathy_label: '推荐版本二 · 共情软着陆',
      can_send_original_directly: false,
    }));

    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <BilateralCommunicationModal
          {...baseProps}
          translateBilateral={translateBilateral}
          voiceRecorder={voiceRecorder}
          speechToTextTransport={speechToTextTransport}
          onSendVoiceMessage={jest.fn(async () => undefined)}
        />
      </SafeAreaProvider>,
    );

    const container = screen.getByTestId('bilateral-modal-container');
    expect(StyleSheet.flatten(container.props.style).paddingBottom).toBe(34);
    await act(async () => {
      DeviceEventEmitter.emit('keyboardDidShow', { endCoordinates: { height: 300 } });
    });
    expect(StyleSheet.flatten(screen.getByTestId('bilateral-modal-container').props.style).paddingBottom).toBe(34);

    const input = screen.getByLabelText('双边沟通输入框');
    expect(input.props.placeholder ?? '').toBe('');
    expect(screen.queryByLabelText('打开表情')).toBeNull();
    expect(screen.queryByLabelText('更多操作')).toBeNull();

    const relayBtn = screen.getByLabelText('请麦麦整理');
    expect(StyleSheet.flatten(relayBtn.props.style).height).toBe(44);

    // Voice toggle & return to keyboard focus
    await fireEvent.press(screen.getByLabelText('切换语音输入'));
    expect(blurSpy).toHaveBeenCalled();
    expect(screen.getByLabelText('按住说话')).toBeTruthy();

    focusSpy.mockClear();
    await fireEvent.press(screen.getByLabelText('展开键盘'));
    expect(focusSpy).toHaveBeenCalled();

    // 3-zone voice: right swipe transcribes into draftInput + attaches vocalEmotion
    await fireEvent.press(screen.getByLabelText('切换语音输入'));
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

    const rightX = Math.round(Dimensions.get('window').width * 0.75);
    await fireEvent(screen.getByLabelText('按住说话'), 'responderGrant', {
      nativeEvent: { touches: [{ pageX: 200, pageY: 700 }] },
      touchHistory,
    });
    await act(async () => {
      jest.advanceTimersByTime(100);
    });
    await fireEvent(screen.getByLabelText('按住说话'), 'responderMove', {
      nativeEvent: { touches: [{ pageX: rightX, pageY: 610 }] },
      touchHistory: {
        ...touchHistory,
        touchBank: [
          {
            ...touchHistory.touchBank[0],
            currentTimeStamp: 2,
            currentPageX: rightX,
            currentPageY: 610,
          },
        ],
        mostRecentTimeStamp: 2,
      },
    });
    await fireEvent(screen.getByLabelText('按住说话'), 'responderRelease', {
      nativeEvent: { touches: [] },
      touchHistory,
    });
    await waitFor(() => {
      expect(screen.getByLabelText('双边沟通输入框').props.value).toBe(
        '你今天都没怎么回我消息',
      );
    });

    // Clear and test normal release -> voice coaching card
    await fireEvent.changeText(screen.getByLabelText('双边沟通输入框'), '');
    await fireEvent.press(screen.getByLabelText('切换语音输入'));
    await fireEvent(screen.getByLabelText('按住说话'), 'responderGrant', {
      nativeEvent: { touches: [{ pageX: 200, pageY: 700 }] },
      touchHistory,
    });
    await act(async () => {
      jest.advanceTimersByTime(100);
    });
    await fireEvent(screen.getByLabelText('按住说话'), 'responderRelease', {
      nativeEvent: { touches: [] },
      touchHistory,
    });
    jest.useRealTimers();

    expect(await screen.findByLabelText('麦麦语音表达建议卡')).toBeTruthy();
    expect(screen.getByLabelText('重新录制语音')).toBeTruthy();
    expect(screen.getByLabelText('直接发送原语音')).toBeTruthy();
    expect(screen.getByLabelText('改发麦麦推荐文字')).toBeTruthy();

    // Switch back to keyboard mode; scrollBeginDrag dismisses keyboard
    const dismissSpy = jest.spyOn(Keyboard, 'dismiss');
    await fireEvent.press(screen.getByLabelText('展开键盘'));
    dismissSpy.mockClear();
    blurSpy.mockClear();
    await fireEvent(screen.getByTestId('bilateral-chat-list'), 'scrollBeginDrag');
    expect(dismissSpy).toHaveBeenCalled();
    expect(blurSpy).toHaveBeenCalled();
    dismissSpy.mockRestore();

    blurSpy.mockRestore();
    focusSpy.mockRestore();
  });
});
