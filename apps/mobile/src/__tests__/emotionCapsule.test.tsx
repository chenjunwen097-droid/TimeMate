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

    // 漂流瓶海默认展示 TA 寄来的海：演示数据海面 / 浅滩 / 海底各 1 枚。
    expect(screen.getByText('TA 寄来的海')).toBeTruthy();
    expect(screen.queryByText('海面很安静，等待下一枚漂来的心事')).toBeNull();
    expect(screen.getByText('海底归档 · 沉睡着 2 枚旧胶囊')).toBeTruthy();

    await fireEvent.press(screen.getByText('封存一枚新胶囊'));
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

    await fireEvent.press(screen.getByText('封存一枚新胶囊'));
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
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/emotion/capsule'));
    expect(screen.getByLabelText('胶囊状态').props.children).toBe(
      'false|||null',
    );
  });

  it('opens the unseal sheet instead of playing aloud, and returns to the shallows', async () => {
    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <PrototypeProvider>
          <CapsuleScreen />
        </PrototypeProvider>
      </SafeAreaProvider>,
    );

    await fireEvent.press(screen.getByLabelText('林屿的情感胶囊，42秒，未拆封'));
    expect(screen.getByText('来自 林屿')).toBeTruthy();
    expect(screen.getByText(/时长 00:42/)).toBeTruthy();
    expect(screen.getByText('想念')).toBeTruthy();
    expect(screen.getByText('在玩偶上听')).toBeTruthy();
    expect(screen.getByText('在手机上听')).toBeTruthy();

    // 演示胶囊没有原声音频：手机上听只给提示，不外放、不标记已听。
    await fireEvent.press(screen.getByText('在手机上听'));
    expect(
      screen.getByText('这枚胶囊没有可直接播放的原声（演示数据仅含文字）'),
    ).toBeTruthy();
    expect(screen.getByText('在玩偶上听')).toBeTruthy();

    await fireEvent.press(screen.getByText('先收起来，稍后再听'));
    expect(screen.queryByText('在玩偶上听')).toBeNull();
    // 拆开后退回浅滩：同一枚瓶子变为已拆封未听。
    expect(screen.getByLabelText('林屿的情感胶囊，42秒，已拆封未听')).toBeTruthy();
  });

  it('authorizes doll playback for a bottle and shows the toast', async () => {
    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <PrototypeProvider>
          <CapsuleScreen />
        </PrototypeProvider>
      </SafeAreaProvider>,
    );

    await fireEvent.press(screen.getByLabelText('林屿的情感胶囊，42秒，未拆封'));
    await fireEvent.press(screen.getByText('在玩偶上听'));
    await waitFor(() =>
      expect(screen.getByText('已授权玩偶播放，5 分钟内有效')).toBeTruthy(),
    );
    expect(screen.queryByText('在玩偶上听')).toBeNull();
  });

  it('shows a newly sent capsule under 我寄出的', async () => {
    function SendHarness() {
      const { setCapsuleVoiceTranscript, sendCapsule } = usePrototype();
      return (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="准备胶囊"
            onPress={() => setCapsuleVoiceTranscript('这是我刚寄出的胶囊。', 12_000)}
          >
            <Text>准备胶囊</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="发送胶囊"
            onPress={() => void sendCapsule()}
          >
            <Text>发送胶囊</Text>
          </Pressable>
          <CapsuleScreen />
        </>
      );
    }

    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <PrototypeProvider>
          <SendHarness />
        </PrototypeProvider>
      </SafeAreaProvider>,
    );

    await fireEvent.press(screen.getByText('我寄出的'));
    expect(screen.getByText('你还没有寄出胶囊，封存第一枚吧')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('准备胶囊'));
    await fireEvent.press(screen.getByLabelText('发送胶囊'));
    await waitFor(() =>
      expect(screen.getByText('这是我刚寄出的胶囊。')).toBeTruthy(),
    );
    // sendCapsule 追加的 memory-capsule-latest 带 media.durationSeconds，
    // 12_000ms 录音对应 12s（见 PrototypeContext.sendCapsule）。
    expect(screen.getByText(/00:12 · .* · 已寄出/)).toBeTruthy();
  });
});
