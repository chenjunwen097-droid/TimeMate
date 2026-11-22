import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Pressable, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import CapsuleScreen, { resolveCapsuleVoiceCancel } from '@/app/emotion/capsule';
import CapsuleResultScreen from '@/app/emotion/capsule-result';
import { PrototypeProvider, usePrototype } from '@/prototype/PrototypeContext';

jest.mock('expo-audio', () => ({
  RecordingPresets: { HIGH_QUALITY: {} },
  useAudioRecorder: () => ({
    prepareToRecordAsync: jest.fn(async () => undefined),
    record: jest.fn(),
    stop: jest.fn(async () => undefined),
    uri: 'file:///cache/capsule.m4a',
    currentTime: 2.0,
    getStatus: jest.fn(() => ({ durationMillis: 2000, fileSize: 2048 })),
    isRecording: false,
  }),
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

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

describe('Emotion Capsule', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('requires recording before the capsule can be typed or generated', async () => {
    expect(resolveCapsuleVoiceCancel(-60)).toBe(true);
    expect(resolveCapsuleVoiceCancel(-20)).toBe(false);

    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <PrototypeProvider>
          <CapsuleScreen />
        </PrototypeProvider>
      </SafeAreaProvider>,
    );

    expect(screen.getByText('先录一段语音给我')).toBeTruthy();
    expect(screen.getByLabelText('语音输入情感胶囊')).toBeTruthy();
    expect(screen.getByText('按住 说话')).toBeTruthy();
    expect(screen.getByLabelText('情感胶囊输入').props.editable).toBe(false);
    expect(screen.getByText('先录制语音')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('情感胶囊输入'), '尝试跳过录音');
    expect(screen.getByLabelText('情感胶囊输入').props.value).toBe('');

    await fireEvent.press(screen.getByText('先录制语音'));
    expect(router.push).not.toHaveBeenCalledWith('/emotion/capsule-result');
  });

  it('enables text confirmation after recording and navigates to read-only preview', async () => {
    function VoiceReadyHarness() {
      const { setCapsuleVoiceTranscript } = usePrototype();
      return (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="模拟语音转写"
            onPress={() =>
              setCapsuleVoiceTranscript('这是从录音转成的文字。', 12_000)
            }
          >
            <Text>模拟语音转写</Text>
          </Pressable>
          <CapsuleScreen />
        </>
      );
    }

    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <PrototypeProvider>
          <VoiceReadyHarness />
        </PrototypeProvider>
      </SafeAreaProvider>,
    );

    await fireEvent.press(screen.getByLabelText('模拟语音转写'));
    expect(screen.getByText('语音已转成文字')).toBeTruthy();
    expect(screen.getByLabelText('情感胶囊输入').props.editable).toBe(true);
    expect(screen.getByText('整理成情感胶囊')).toBeTruthy();

    await fireEvent.changeText(
      screen.getByLabelText('情感胶囊输入'),
      '确认并微调后的胶囊文字。',
    );
    await fireEvent.press(screen.getByText('整理成情感胶囊'));
    expect(router.push).toHaveBeenCalledWith('/emotion/capsule-result');
  });

  it('shows a read-only partner preview and sends the confirmed capsule', async () => {
    const sendCapsuleMessage = jest.fn().mockResolvedValue(undefined);
    function ResultHarness() {
      const {
        capsuleInput,
        capsuleResult,
        capsuleVoiceDurationMs,
        capsuleVoiceReady,
        setCapsuleVoiceTranscript,
      } = usePrototype();
      return (
        <>
          <Text accessibilityLabel="胶囊状态">
            {`${capsuleVoiceReady}|${capsuleInput}|${capsuleResult}|${capsuleVoiceDurationMs}`}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="准备语音来源"
            onPress={() =>
              setCapsuleVoiceTranscript(
                '亲爱的，最近我们都有点忙。我还是很想你，也希望忙完以后能好好听听彼此今天发生了什么。',
                9_000,
              )
            }
          >
            <Text>准备语音来源</Text>
          </Pressable>
          <CapsuleResultScreen />
        </>
      );
    }
    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <PrototypeProvider
          memorySync={{
            load: jest.fn().mockResolvedValue({ items: [] }),
            setFavorite: jest.fn(),
            remove: jest.fn(),
          }}
          sendCapsuleMessage={sendCapsuleMessage}
        >
          <ResultHarness />
        </PrototypeProvider>
      </SafeAreaProvider>,
    );

    await fireEvent.press(screen.getByLabelText('准备语音来源'));
    expect(screen.queryByLabelText('情感胶囊结果')).toBeNull();
    expect(screen.getByText('9″ 真实语音')).toBeTruthy();
    expect(screen.getByText('轻点试拆封')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('试拆封情感胶囊'));
    const previewNode = screen.getByLabelText('情感胶囊结果');
    expect(previewNode.type).toBe('Text');
    expect(screen.getByText('源自 9″ 真实语音')).toBeTruthy();
    expect(screen.getByText('返回修改')).toBeTruthy();

    await fireEvent.press(screen.getByText('发送给 TA'));

    await waitFor(() => expect(sendCapsuleMessage).toHaveBeenCalledTimes(1));
    expect(sendCapsuleMessage).toHaveBeenCalledWith(
      '亲爱的，最近我们都有点忙。我还是很想你，也希望忙完以后能好好听听彼此今天发生了什么。',
      9_000,
    );
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/'));
    expect(screen.getByLabelText('胶囊状态').props.children).toBe(
      'false|||null',
    );
  });
});
