import type { AudioRecorder } from 'expo-audio';
import { setAudioModeAsync } from 'expo-audio';

import { createExpoVoiceRecorder } from '@/privateVent/recorder';

jest.mock('expo-audio', () => ({
  AudioModule: {
    requestRecordingPermissionsAsync: jest.fn(),
  },
  setAudioModeAsync: jest.fn(),
}));
jest.mock('expo-file-system', () => ({
  File: jest.fn().mockImplementation(() => ({
    size: 8192,
    exists: false,
    delete: jest.fn(),
  })),
}));

function createRecorder(): AudioRecorder {
  return {
    stop: jest.fn(async () => undefined),
    uri: 'blob:http://127.0.0.1:8091/private-vent-recording',
    currentTime: 18.2,
    getStatus: jest.fn(() => ({ fileSize: 4096 })),
    isRecording: false,
  } as unknown as AudioRecorder;
}

describe('Private Vent recorder metadata', () => {
  it('reports browser recordings as webm using the recorder byte count', async () => {
    const recorder = createRecorder();
    const webRecorder = createExpoVoiceRecorder(recorder, 'web');
    const revoke = jest.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);

    const audio = await webRecorder.stop();

    expect(audio).toEqual({
      uri: recorder.uri,
      content_type: 'audio/webm',
      size_bytes: 4096,
      duration_ms: 18_200,
    });
    expect(setAudioModeAsync).toHaveBeenLastCalledWith(
      expect.objectContaining({ allowsRecording: false }),
    );

    await webRecorder.discard(audio);
    expect(revoke).toHaveBeenCalledWith(audio.uri);
    revoke.mockRestore();
  });

  it('preserves recording duration when Android resets currentTime on stop', async () => {
    const nativeRecorder = {
      prepareToRecordAsync: jest.fn(async () => undefined),
      record: jest.fn(),
      stop: jest.fn(async () => {
        nativeRecorder.currentTime = 0;
      }),
      uri: 'file:///cache/voice-note.m4a',
      currentTime: 0,
      getStatus: jest.fn(() => ({
        durationMillis: 2800,
        fileSize: 8192,
      })),
      isRecording: true,
    } as unknown as AudioRecorder;
    const voiceRecorder = createExpoVoiceRecorder(nativeRecorder, 'android');

    await voiceRecorder.start();
    const audio = await voiceRecorder.stop();

    expect(audio).toEqual({
      uri: 'file:///cache/voice-note.m4a',
      content_type: 'audio/m4a',
      size_bytes: 8192,
      duration_ms: 2800,
    });
  });
});
