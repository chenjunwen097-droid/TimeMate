import { act, fireEvent, render } from '@testing-library/react-native';
import { useState } from 'react';
import { Dimensions, Keyboard, StyleSheet, TextInput } from 'react-native';

import {
  MessageComposer,
  resolveVoiceZone,
} from '@/messages/components/MessageComposer';
import {
  computeComposerPanelTargetHeight,
  type ComposerPanelMode,
  INITIAL_COMPOSER_STATE,
} from '@/messages/composerStateMachine';
import { colors } from '@/theme';

function ComposerHarness({
  onSend = jest.fn(),
  onAlbum = jest.fn(),
  onCamera = jest.fn(),
  onFile = jest.fn(),
  onBilateral = jest.fn(),
  onVoiceStart = jest.fn(async () => true),
  onVoiceRelease = jest.fn(),
  initialValue = '',
  uploading = false,
  dismissSignal = 0,
  onModeChange,
}: {
  onSend?: jest.Mock;
  onAlbum?: jest.Mock;
  onCamera?: jest.Mock;
  onFile?: jest.Mock;
  onBilateral?: jest.Mock;
  onVoiceStart?: jest.Mock;
  onVoiceRelease?: jest.Mock;
  initialValue?: string;
  uploading?: boolean;
  dismissSignal?: number;
  onModeChange?: (mode: ComposerPanelMode) => void;
}) {
  const [value, setValue] = useState(initialValue);
  return (
    <MessageComposer
      value={value}
      onChangeText={setValue}
      onSend={onSend}
      onVoiceStart={onVoiceStart}
      onVoiceRelease={onVoiceRelease}
      onVoiceCancel={jest.fn()}
      onVoiceTranscribe={jest.fn()}
      onAlbum={onAlbum}
      onCamera={onCamera}
      onFile={onFile}
      onBilateral={onBilateral}
      recording={false}
      uploading={uploading}
      dismissSignal={dismissSignal}
      onModeChange={onModeChange}
    />
  );
}

describe('MessageComposer', () => {
  it('resolves the release action from left/right screen halves and upward slide', () => {
    expect(resolveVoiceZone(0, -50, 120, 390)).toBe('cancel');
    expect(resolveVoiceZone(0, -50, 260, 390)).toBe('transcribe');
    expect(resolveVoiceZone(0, -15, 120, 390)).toBe('send');
    expect(resolveVoiceZone(-70, -90)).toBe('cancel');
    expect(resolveVoiceZone(70, -90)).toBe('transcribe');
    expect(resolveVoiceZone(10, -90)).toBe('send');
    expect(resolveVoiceZone(-70, -20)).toBe('send');
  });

  it('starts only after a hold and sends immediately on release', async () => {
    jest.useFakeTimers();
    const onVoiceStart = jest.fn(async () => true);
    const onVoiceRelease = jest.fn();
    const screen = await render(
      <ComposerHarness
        onVoiceStart={onVoiceStart}
        onVoiceRelease={onVoiceRelease}
      />,
    );
    await fireEvent.press(screen.getByLabelText('切换语音输入'));
    const voiceButton = screen.getByLabelText('按住说话');
    expect(screen.getByLabelText('展开键盘')).toBeTruthy();
    expect(screen.getByLabelText('打开表情')).toBeTruthy();
    expect(screen.getByLabelText('更多操作')).toBeTruthy();
    const touchHistory = {
      touchBank: [
        {
          touchActive: true,
          currentTimeStamp: 1,
          currentPageX: 300,
          currentPageY: 700,
          previousPageX: 300,
          previousPageY: 700,
        },
      ],
      numberActiveTouches: 1,
      indexOfSingleActiveTouch: 0,
      mostRecentTimeStamp: 1,
    };

    await fireEvent(voiceButton, 'responderGrant', {
      nativeEvent: { touches: [{ pageX: 300, pageY: 700 }] },
      touchHistory,
    });
    await act(async () => {
      jest.advanceTimersByTime(230);
    });
    expect(onVoiceStart).toHaveBeenCalledTimes(1);

    await fireEvent(voiceButton, 'responderRelease', {
      nativeEvent: { touches: [] },
      touchHistory,
    });
    expect(onVoiceRelease).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  it('keeps recording after sliding into cancel and cancels only on release', async () => {
    jest.useFakeTimers();
    const onVoiceStart = jest.fn(async () => true);
    const onVoiceCancel = jest.fn();
    const voiceProps = {
      value: '',
      onChangeText: jest.fn(),
      onSend: jest.fn(),
      onVoiceCancel,
      onAlbum: jest.fn(),
      onCamera: jest.fn(),
      onFile: jest.fn(),
      uploading: false,
    };
    function RecordingHarness() {
      const [recording, setRecording] = useState(false);
      return (
        <MessageComposer
          {...voiceProps}
          recording={recording}
          onVoiceStart={async () => {
            setRecording(true);
            return onVoiceStart();
          }}
          onVoiceRelease={() => setRecording(false)}
          onVoiceCancel={() => {
            setRecording(false);
            onVoiceCancel();
          }}
          onVoiceTranscribe={() => setRecording(false)}
        />
      );
    }
    const screen = await render(<RecordingHarness />);
    await fireEvent.press(screen.getByLabelText('切换语音输入'));
    const voiceButton = screen.getByLabelText('按住说话');
    const initialHistory = {
      touchBank: [
        {
          touchActive: true,
          currentTimeStamp: 1,
          currentPageX: 300,
          currentPageY: 700,
          previousPageX: 300,
          previousPageY: 700,
        },
      ],
      numberActiveTouches: 1,
      indexOfSingleActiveTouch: 0,
      mostRecentTimeStamp: 1,
    };
    await fireEvent(voiceButton, 'responderGrant', {
      nativeEvent: { touches: [{ pageX: 300, pageY: 700 }] },
      touchHistory: initialHistory,
    });
    await act(async () => {
      jest.advanceTimersByTime(230);
    });

    await fireEvent(voiceButton, 'responderMove', {
      nativeEvent: { touches: [{ pageX: 230, pageY: 610 }] },
      touchHistory: {
        ...initialHistory,
        touchBank: [
          {
            ...initialHistory.touchBank[0],
            currentTimeStamp: 2,
            currentPageX: 230,
            currentPageY: 610,
          },
        ],
        mostRecentTimeStamp: 2,
      },
    });
    expect(screen.getByText('松开取消')).toBeTruthy();
    expect(onVoiceCancel).not.toHaveBeenCalled();

    await fireEvent(voiceButton, 'responderRelease', {
      nativeEvent: { touches: [] },
      touchHistory: initialHistory,
    });
    expect(onVoiceCancel).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  it('highlights cancel zone in red and transcribe zone in blue when sliding up', async () => {
    jest.useFakeTimers();
    const onVoiceStart = jest.fn(async () => true);
    const onVoiceCancel = jest.fn();
    const onVoiceTranscribe = jest.fn();
    function RecordingHarness() {
      const [recording, setRecording] = useState(false);
      return (
        <MessageComposer
          value=""
          onChangeText={jest.fn()}
          onSend={jest.fn()}
          onVoiceStart={async () => {
            setRecording(true);
            return onVoiceStart();
          }}
          onVoiceRelease={() => setRecording(false)}
          onVoiceCancel={() => {
            setRecording(false);
            onVoiceCancel();
          }}
          onVoiceTranscribe={() => {
            setRecording(false);
            onVoiceTranscribe();
          }}
          onAlbum={jest.fn()}
          onCamera={jest.fn()}
          onFile={jest.fn()}
          recording={recording}
          uploading={false}
        />
      );
    }
    const screen = await render(<RecordingHarness />);
    await fireEvent.press(screen.getByLabelText('切换语音输入'));
    const voiceButton = screen.getByLabelText('按住说话');
    const initialHistory = {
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
    await fireEvent(voiceButton, 'responderGrant', {
      nativeEvent: { touches: [{ pageX: 200, pageY: 700 }] },
      touchHistory: initialHistory,
    });
    await act(async () => {
      jest.advanceTimersByTime(100);
    });

    const screenWidth = Dimensions.get('window').width;
    const leftX = Math.round(screenWidth * 0.25);
    const rightX = Math.round(screenWidth * 0.75);
    await fireEvent(voiceButton, 'responderMove', {
      nativeEvent: { touches: [{ pageX: leftX, pageY: 610 }] },
      touchHistory: {
        ...initialHistory,
        touchBank: [
          {
            ...initialHistory.touchBank[0],
            currentTimeStamp: 2,
            currentPageX: leftX,
            currentPageY: 610,
          },
        ],
        mostRecentTimeStamp: 2,
      },
    });
    expect(screen.getByText('松开取消')).toBeTruthy();
    expect(
      StyleSheet.flatten(screen.getByLabelText('左半屏取消区').props.style)
        .backgroundColor,
    ).toBe(colors.danger);
    expect(
      StyleSheet.flatten(screen.getByLabelText('按住说话').props.style)
        .backgroundColor,
    ).toBe(colors.danger);

    await fireEvent(voiceButton, 'responderMove', {
      nativeEvent: { touches: [{ pageX: rightX, pageY: 610 }] },
      touchHistory: {
        ...initialHistory,
        touchBank: [
          {
            ...initialHistory.touchBank[0],
            currentTimeStamp: 3,
            currentPageX: rightX,
            currentPageY: 610,
          },
        ],
        mostRecentTimeStamp: 3,
      },
    });
    expect(screen.getByText('松开转文字')).toBeTruthy();
    expect(
      StyleSheet.flatten(screen.getByLabelText('右半屏转文字区').props.style)
        .backgroundColor,
    ).toBe('#7C93B0');
    expect(
      StyleSheet.flatten(screen.getByLabelText('按住说话').props.style)
        .backgroundColor,
    ).toBe('#7C93B0');

    await fireEvent(voiceButton, 'responderRelease', {
      nativeEvent: { touches: [] },
      touchHistory: initialHistory,
    });
    expect(onVoiceTranscribe).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  it('keeps WeChat-style layout in voice mode and allows direct switch to emoji or toolbar', async () => {
    const focusSpy = jest.spyOn(TextInput.prototype, 'focus');
    const blurSpy = jest.spyOn(TextInput.prototype, 'blur');
    const screen = await render(<ComposerHarness />);

    expect(screen.getByLabelText('切换语音输入')).toBeTruthy();
    expect(screen.getByLabelText('打开表情')).toBeTruthy();
    expect(screen.getByLabelText('更多操作')).toBeTruthy();
    expect(screen.queryByLabelText('发送消息')).toBeNull();

    await fireEvent.press(screen.getByLabelText('切换语音输入'));
    expect(screen.getByLabelText('按住说话')).toBeTruthy();
    expect(screen.getByLabelText('展开键盘')).toBeTruthy();
    expect(screen.getByLabelText('打开表情')).toBeTruthy();
    expect(screen.getByLabelText('更多操作')).toBeTruthy();
    expect(screen.queryByLabelText('消息输入框')).toBeNull();

    await fireEvent.press(screen.getByLabelText('打开表情'));
    expect(screen.getByLabelText('Unicode 表情面板')).toBeTruthy();
    expect(screen.getByLabelText('关闭表情')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('切换语音输入'));
    expect(screen.getByLabelText('按住说话')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('更多操作'));
    expect(screen.getByLabelText('更多操作面板')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('切换语音输入'));
    focusSpy.mockClear();
    blurSpy.mockClear();
    await fireEvent.press(screen.getByLabelText('展开键盘'));
    expect(screen.getByLabelText('消息输入框').props.editable).toBe(true);
    expect(screen.getByLabelText('切换语音输入')).toBeTruthy();
    expect(blurSpy).not.toHaveBeenCalled();
    expect(focusSpy).toHaveBeenCalled();
    focusSpy.mockRestore();
    blurSpy.mockRestore();
  });

  it('shows voice toggle, emoji, and send button when the draft has content', async () => {
    const screen = await render(<ComposerHarness />);
    await fireEvent.changeText(screen.getByLabelText('消息输入框'), '你好');

    expect(screen.getByLabelText('切换语音输入')).toBeTruthy();
    expect(screen.queryByLabelText('按住说话')).toBeNull();
    expect(screen.getByLabelText('打开表情')).toBeTruthy();
    expect(screen.getByLabelText('发送消息')).toBeTruthy();
    expect(screen.queryByLabelText('更多操作')).toBeNull();
  });

  it('blurs input when opening emoji panel, inserts emoji without focusing, and focuses input on second tap', async () => {
    const dismissSpy = jest.spyOn(Keyboard, 'dismiss');
    const focusSpy = jest.spyOn(TextInput.prototype, 'focus');
    const blurSpy = jest.spyOn(TextInput.prototype, 'blur');
    const screen = await render(<ComposerHarness initialValue="你好" />);
    const input = screen.getByLabelText('消息输入框');
    await fireEvent(input, 'selectionChange', {
      nativeEvent: { selection: { start: 1, end: 1 } },
    });
    focusSpy.mockClear();
    blurSpy.mockClear();
    dismissSpy.mockClear();

    await fireEvent.press(screen.getByLabelText('打开表情'));
    expect(dismissSpy).toHaveBeenCalled();
    expect(blurSpy).toHaveBeenCalled();
    expect(focusSpy).not.toHaveBeenCalled();
    expect(screen.getByLabelText('关闭表情')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('插入表情 😊'));
    const updatedInput = screen.getByLabelText('消息输入框');
    expect(updatedInput.props.value).toBe('你😊好');
    expect(updatedInput.props.selection).toEqual({ start: 3, end: 3 });
    expect(focusSpy).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Unicode 表情面板')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('关闭表情'));
    expect(focusSpy).toHaveBeenCalled();
    focusSpy.mockRestore();
    blurSpy.mockRestore();
    dismissSpy.mockRestore();
  });

  it('keeps + icon unchanged when toolbar is open and returns to keyboard on second tap', async () => {
    expect(
      computeComposerPanelTargetHeight(
        { mode: 'toolbar', holdSlot: null, instantSwap: false },
        300,
      ),
    ).toBe(300);
    expect(
      computeComposerPanelTargetHeight(
        { mode: 'emoji', holdSlot: null, instantSwap: false },
        300,
      ),
    ).toBe(300);

    const onAlbum = jest.fn();
    const onCamera = jest.fn();
    const onFile = jest.fn();
    const onBilateral = jest.fn();
    const focusSpy = jest.spyOn(TextInput.prototype, 'focus');
    const screen = await render(
      <ComposerHarness
        onAlbum={onAlbum}
        onCamera={onCamera}
        onFile={onFile}
          onBilateral={onBilateral}
      />,
    );

    const plusBtn = screen.getByLabelText('更多操作');
    await fireEvent.press(plusBtn);
    expect(screen.getByText('相册')).toBeTruthy();
    expect(screen.getByText('拍照')).toBeTruthy();
    expect(screen.getByText('文件')).toBeTruthy();
    expect(screen.queryByText('沟通状态')).toBeNull();
    expect(screen.getByText('双边沟通')).toBeTruthy();
    // 四个按钮对称 2×2：等宽 47%–48%、行内 gap 12、居中对齐
    const toolbarLabels = ['相册', '拍照', '文件', '双边沟通'];
    const widths = toolbarLabels.map((label) => {
      const style = StyleSheet.flatten(
        screen.getByLabelText(label).props.style,
      ) as { width?: string };
      return Number.parseFloat(String(style.width));
    });
    widths.forEach((width) => {
      expect(width).toBeGreaterThanOrEqual(47);
      expect(width).toBeLessThanOrEqual(48);
    });
    expect(new Set(widths).size).toBe(1);
    const rowStyles = toolbarLabels.map(
      (label) =>
        StyleSheet.flatten(screen.getByLabelText(label).parent?.props.style) as {
          gap?: number;
          justifyContent?: string;
        },
    );
    rowStyles.forEach((rowStyle) => {
      expect(rowStyle.gap).toBe(12);
      expect(rowStyle.justifyContent).toBe('center');
    });
    // 前两项同行、后两项同行，且两行不同
    const parents = toolbarLabels.map(
      (label) => screen.getByLabelText(label).parent,
    );
    expect(parents[0]).toBe(parents[1]);
    expect(parents[2]).toBe(parents[3]);
    expect(parents[0]).not.toBe(parents[2]);
    expect(screen.queryByText('情感胶囊')).toBeNull();
    // Ensure '+' never turns into '×' (close)
    expect(screen.getByLabelText('更多操作')).toBeTruthy();
    expect(screen.queryByTestId('composer-close-icon')).toBeNull();

    focusSpy.mockClear();
    await fireEvent.press(screen.getByLabelText('更多操作'));
    expect(focusSpy).toHaveBeenCalled();
    focusSpy.mockRestore();

    await fireEvent.press(screen.getByLabelText('更多操作'));
    await fireEvent.press(screen.getByText('相册'));
    await fireEvent.press(screen.getByLabelText('更多操作'));
    await fireEvent.press(screen.getByText('拍照'));
    await fireEvent.press(screen.getByLabelText('更多操作'));
    await fireEvent.press(screen.getByText('文件'));
    await fireEvent.press(screen.getByLabelText('更多操作'));
    await fireEvent.press(screen.getByText('双边沟通'));

    expect(onAlbum).toHaveBeenCalledTimes(1);
    expect(onCamera).toHaveBeenCalledTimes(1);
    expect(onFile).toHaveBeenCalledTimes(1);
    expect(onBilateral).toHaveBeenCalledTimes(1);
  });

  it('shows an uploading indicator in empty-draft mode while transcribing', async () => {
    const screen = await render(<ComposerHarness initialValue="" uploading />);

    expect(screen.getByTestId('composer-uploading-indicator')).toBeTruthy();
    expect(screen.getByLabelText('正在处理')).toBeTruthy();
    expect(screen.queryByLabelText('切换语音输入')).toBeNull();

    await screen.rerender(<ComposerHarness initialValue="" uploading={false} />);
    expect(screen.queryByTestId('composer-uploading-indicator')).toBeNull();
    expect(screen.getByLabelText('切换语音输入')).toBeTruthy();
  });

  it('shows an uploading indicator inside the voice bar when uploading is true', async () => {
    const screen = await render(<ComposerHarness initialValue="" uploading={false} />);

    await fireEvent.press(screen.getByLabelText('切换语音输入'));
    await screen.rerender(<ComposerHarness initialValue="" uploading />);

    expect(screen.getByTestId('composer-uploading-indicator')).toBeTruthy();
    expect(screen.getByText('正在处理…')).toBeTruthy();
  });

  it('supports holdSlot heights and closes panel and voice mode via dismissSignal', async () => {
    expect(
      computeComposerPanelTargetHeight(
        { mode: 'keyboard', holdSlot: 'emoji', instantSwap: true },
        300,
      ),
    ).toBe(300);
    expect(computeComposerPanelTargetHeight(INITIAL_COMPOSER_STATE, 300)).toBe(0);

    const onModeChange = jest.fn();
    const screen = await render(
      <ComposerHarness
        initialValue=""
        dismissSignal={0}
        onModeChange={onModeChange}
      />,
    );

    await fireEvent.press(screen.getByLabelText('更多操作'));
    expect(screen.getByLabelText('更多操作面板')).toBeTruthy();
    expect(onModeChange).toHaveBeenLastCalledWith('toolbar');
    await screen.rerender(
      <ComposerHarness
        initialValue=""
        dismissSignal={1}
        onModeChange={onModeChange}
      />,
    );
    expect(screen.queryByLabelText('更多操作面板')).toBeNull();
    expect(onModeChange).toHaveBeenLastCalledWith('none');

    await fireEvent.press(screen.getByLabelText('切换语音输入'));
    expect(screen.getByLabelText('按住说话')).toBeTruthy();
    expect(onModeChange).toHaveBeenLastCalledWith('voice');

    await screen.rerender(
      <ComposerHarness
        initialValue=""
        dismissSignal={2}
        onModeChange={onModeChange}
      />,
    );
    expect(screen.queryByLabelText('按住说话')).toBeNull();
    expect(onModeChange).toHaveBeenLastCalledWith('none');
  });

  it('supports capability-gated minimal mode without emoji/toolbar and uniform 44px send button', async () => {
    const onSend = jest.fn();
    const screen = await render(
      <MessageComposer
        value=""
        onChangeText={jest.fn()}
        onSend={onSend}
        recording={false}
        uploading={false}
        capabilities={{ voice: true, emoji: false, toolbar: false }}
        voiceGestureMode="two_zone"
        inputAccessibilityLabel="极简输入框"
        sendAccessibilityLabel="极简发送"
      />,
    );

    expect(screen.getByLabelText('切换语音输入')).toBeTruthy();
    expect(screen.queryByLabelText('打开表情')).toBeNull();
    expect(screen.queryByLabelText('更多操作')).toBeNull();
    const sendBtn = screen.getByLabelText('极简发送');
    expect(sendBtn.props.accessibilityState?.disabled ?? true).toBe(true);
    const sendStyleFn = sendBtn.props.style;
    const flattened = StyleSheet.flatten(
      typeof sendStyleFn === 'function' ? sendStyleFn({ pressed: false }) : sendStyleFn,
    );
    expect(flattened.height).toBe(44);
  });
});
