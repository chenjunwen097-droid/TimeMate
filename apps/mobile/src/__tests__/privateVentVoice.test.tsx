import { fireEvent, render } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { PrivateVentScreen } from '@/privateVent/PrivateVentScreen';
import { PrivateVentVoiceScreen } from '@/privateVent/VoiceScreen';
import type {
  PrivateReflection,
  PrivateVentVoiceTransport,
  RecordedAudio,
  VoiceRecorder,
} from '@/privateVent/types';
import { PrototypeProvider, usePrototype } from '@/prototype/PrototypeContext';
import type { SpeechToTextTransport } from '@/speechToText/types';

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

const recording: RecordedAudio = {
  uri: 'file:///cache/private-vent.m4a',
  content_type: 'audio/m4a',
  size_bytes: 4096,
  duration_ms: 18_000,
};

const audioReflection: PrivateReflection = {
  id: 'private-audio-1',
  source_text: '这是从语音得到的私密转写。',
  transcript: '这是从语音得到的私密转写。',
  input_mode: 'audio',
  analysis: {
    surface_emotion: '可能有一点失落和想念。',
    triggering_event: '等待回复时开始不安。',
    possible_need: '需要被回应和明确沟通时间。',
    desired_response: '希望先被理解，再约定方便的时间。',
  },
  drafts: {
    emotion_only: '我现在有一点失落。',
    need_minimal: '我有些不安，能告诉我什么时候方便回吗？',
    original: '这是从语音得到的私密转写。',
  },
  created_at: '2026-11-15T10:00:00Z',
  expires_at: '2026-12-15T10:00:00Z',
};

function createRecorder(overrides: Partial<VoiceRecorder> = {}): VoiceRecorder {
  return {
    requestPermission: jest.fn(async () => true),
    start: jest.fn(async () => undefined),
    stop: jest.fn(async () => recording),
    cancel: jest.fn(async () => undefined),
    discard: jest.fn(async () => undefined),
    ...overrides,
  };
}

function createTransport(
  overrides: Partial<PrivateVentVoiceTransport> = {},
): PrivateVentVoiceTransport {
  return {
    transcribe: jest.fn(),
    ...overrides,
  };
}

async function renderVoice(
  recorder: VoiceRecorder,
  transport: PrivateVentVoiceTransport,
) {
  return await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <PrototypeProvider>
        <PrivateVentVoiceScreen recorder={recorder} transport={transport} />
      </PrototypeProvider>
    </SafeAreaProvider>,
  );
}

describe('Private Vent voice journey', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('explains microphone use before requesting permission', async () => {
    const recorder = createRecorder();
    const screen = await renderVoice(recorder, createTransport());

    expect(
      screen.getByText(
        '麦克风只在你选择语音整理时开启，录音仅用于生成这次私密转写。',
      ),
    ).toBeTruthy();
    expect(recorder.requestPermission).not.toHaveBeenCalled();
    expect(recorder.start).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByText('允许麦克风并开始录音'));

    expect(recorder.requestPermission).toHaveBeenCalledTimes(1);
    expect(recorder.start).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('正在听你说')).toBeTruthy();
  });

  it('can cancel a recording before upload without starting transcription', async () => {
    const recorder = createRecorder();
    const transport = createTransport();
    const screen = await renderVoice(recorder, transport);

    await fireEvent.press(screen.getByText('允许麦克风并开始录音'));
    expect(await screen.findByText('正在听你说')).toBeTruthy();
    await fireEvent.press(screen.getByText('取消录音'));

    expect(recorder.cancel).toHaveBeenCalledTimes(1);
    expect(recorder.stop).not.toHaveBeenCalled();
    expect(transport.transcribe).not.toHaveBeenCalled();
    expect(screen.getByText('准备好时，再开始录音')).toBeTruthy();
  });

  it('shows failure and retries the same recording without clearing composer text', async () => {
    const transcribe = jest
      .fn()
      .mockRejectedValueOnce(new Error('upload failed'))
      .mockImplementationOnce(async (_audio, onProgress) => {
        onProgress(50);
        onProgress(100);
        return audioReflection;
      });
    const recorder = createRecorder();
    const transport = createTransport({ transcribe });

    function Harness() {
      const { composerDraft, setComposerDraft } = usePrototype();
      return (
        <>
          <Pressable
            accessibilityLabel="保留现有草稿"
            onPress={() => setComposerDraft('这段普通消息草稿不能丢')}
          >
            <Text>保留现有草稿</Text>
          </Pressable>
          <Text testID="composer-text">{composerDraft}</Text>
          <PrivateVentVoiceScreen recorder={recorder} transport={transport} />
        </>
      );
    }

    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <PrototypeProvider>
          <Harness />
        </PrototypeProvider>
      </SafeAreaProvider>,
    );
    await fireEvent.press(screen.getByLabelText('保留现有草稿'));
    await fireEvent.press(screen.getByText('允许麦克风并开始录音'));
    await screen.findByText('正在听你说');
    await fireEvent.press(screen.getByText('说完了'));

    expect(await screen.findByText('这段语音没有成功处理')).toBeTruthy();
    expect(screen.getByTestId('composer-text').props.children).toBe(
      '这段普通消息草稿不能丢',
    );
    await fireEvent.press(screen.getByText('重新上传'));

    expect(await screen.findByText('已经转成文字')).toBeTruthy();
    expect(screen.getByText('这是从语音得到的私密转写。')).toBeTruthy();
    expect(transcribe).toHaveBeenCalledTimes(2);
    expect(transcribe.mock.calls[1][0]).toEqual(recording);
    expect(recorder.discard).toHaveBeenCalledWith(recording);
    expect(screen.getByTestId('composer-text').props.children).toBe(
      '这段普通消息草稿不能丢',
    );
    await fireEvent.press(screen.getByText('继续整理心情'));
    expect(router.replace).toHaveBeenCalledWith('/private-vent');
  });

  it('shows the transcript beside the four dimensions and drafts', async () => {
    const recorder = createRecorder();
    const transport = createTransport({
      transcribe: jest.fn(async (_audio, onProgress) => {
        onProgress(100);
        return audioReflection;
      }),
    });
    const textTransport = {
      createReflection: jest.fn(async () => audioReflection),
    };

    function Harness() {
      const [showResult, setShowResult] = useState(false);
      const { voiceReflection } = usePrototype();
      return (
        <>
          {showResult ? (
            <PrivateVentScreen
              transport={textTransport}
              initialReflection={voiceReflection}
            />
          ) : (
            <PrivateVentVoiceScreen recorder={recorder} transport={transport} />
          )}
          <Pressable
            accessibilityLabel="继续到私密结果"
            onPress={() => setShowResult(true)}
          >
            <Text>继续到私密结果</Text>
          </Pressable>
        </>
      );
    }

    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <PrototypeProvider>
          <Harness />
        </PrototypeProvider>
      </SafeAreaProvider>,
    );
    await fireEvent.press(screen.getByText('允许麦克风并开始录音'));
    await screen.findByText('正在听你说');
    await fireEvent.press(screen.getByText('说完了'));
    expect(await screen.findByText('已经转成文字')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('继续到私密结果'));

    expect(screen.getByText('这次语音的私密转写')).toBeTruthy();
    expect(screen.getByText('表层情绪')).toBeTruthy();
    expect(screen.getByText('触发事件')).toBeTruthy();
    expect(screen.getByText('可能的需要')).toBeTruthy();
    expect(screen.getByText('期望的回应')).toBeTruthy();
    expect(screen.getByText('只说心情')).toBeTruthy();
  });

  it('uses transcript-only speech input for a capsule without creating a Private Vent reflection', async () => {
    const recorder = createRecorder();
    const privateTransport = createTransport();
    const capsuleTransport: SpeechToTextTransport = {
      transcribe: jest.fn(async (_audio, onProgress) => {
        onProgress(100);
        return { transcript: '这是情感胶囊的语音转写。' };
      }),
    };

    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <PrototypeProvider>
          <PrivateVentVoiceScreen
            recorder={recorder}
            transport={privateTransport}
            capsuleTransport={capsuleTransport}
            mode="capsule"
          />
        </PrototypeProvider>
      </SafeAreaProvider>,
    );
    await fireEvent.press(screen.getByText('允许麦克风并开始录音'));
    await screen.findByText('正在听你说');
    await fireEvent.press(screen.getByText('说完了'));

    expect(await screen.findByText('这是情感胶囊的语音转写。')).toBeTruthy();
    expect(capsuleTransport.transcribe).toHaveBeenCalledWith(
      recording,
      expect.any(Function),
    );
    expect(privateTransport.transcribe).not.toHaveBeenCalled();
    expect(screen.getByText('用在情感胶囊')).toBeTruthy();
    expect(screen.queryByText('改为手动写胶囊')).toBeNull();
  });
});
