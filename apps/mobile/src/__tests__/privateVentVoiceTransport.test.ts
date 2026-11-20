import type { AuthenticatedRequest } from '@/api/client';
import type { PrivateReflection, RecordedAudio } from '@/privateVent/types';
import { createPrivateVentVoiceTransport } from '@/privateVent/voiceTransport';

const audio: RecordedAudio = {
  uri: 'file:///cache/voice.m4a',
  content_type: 'audio/m4a',
  size_bytes: 4096,
  duration_ms: 18_000,
};

const reflection: PrivateReflection = {
  id: 'private-audio-1',
  source_text: '语音转写',
  transcript: '语音转写',
  input_mode: 'audio',
  analysis: {
    surface_emotion: '情绪',
    triggering_event: '事件',
    possible_need: '需要',
    desired_response: '回应',
  },
  drafts: {
    emotion_only: '心情草稿',
    need_minimal: '需要草稿',
    original: '语音转写',
  },
  created_at: '2026-11-15T10:00:00Z',
  expires_at: '2026-12-15T10:00:00Z',
};

describe('Private Vent voice transport', () => {
  it('uploads to a private target with progress then transcribes the attempt', async () => {
    const request = jest
      .fn()
      .mockResolvedValueOnce({
        attempt_id: 'attempt-1',
        upload_url: 'https://private.example/upload?signature=temporary',
        method: 'PUT',
        headers: { 'Content-Type': 'audio/m4a' },
        expires_at: '2026-11-15T10:10:00Z',
      })
      .mockResolvedValueOnce(reflection) as unknown as AuthenticatedRequest;
    const uploadBlob = jest.fn(async (_target, _blob, onProgress) => {
      onProgress(40);
      onProgress(100);
    });
    const progress: number[] = [];
    const transport = createPrivateVentVoiceTransport(request, {
      platform: 'web',
      loadBlob: async () => new Blob(['private audio'], { type: 'audio/m4a' }),
      uploadBlob,
    });

    const result = await transport.transcribe(audio, (percent) =>
      progress.push(percent),
    );

    expect(result).toEqual(reflection);
    expect(request).toHaveBeenNthCalledWith(
      1,
      '/api/v1/private-vents/audio/uploads',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(uploadBlob).toHaveBeenCalledWith(
      expect.objectContaining({ attempt_id: 'attempt-1' }),
      expect.any(Blob),
      expect.any(Function),
    );
    expect(request).toHaveBeenNthCalledWith(
      2,
      '/api/v1/private-vents/audio/attempt-1/transcribe',
      { method: 'POST' },
    );
    expect(progress).toEqual([40, 100]);
  });

  it('requests upload metadata using the recorded blob MIME type', async () => {
    const request = jest
      .fn()
      .mockResolvedValueOnce({
        attempt_id: 'attempt-webm',
        upload_url: 'https://private.example/upload?signature=temporary',
        method: 'PUT',
        headers: { 'Content-Type': 'audio/webm' },
        expires_at: '2026-11-15T10:10:00Z',
      })
      .mockResolvedValueOnce(reflection) as unknown as AuthenticatedRequest;
    const transport = createPrivateVentVoiceTransport(request, {
      platform: 'web',
      loadBlob: async () =>
        new Blob(['browser recording'], { type: 'audio/webm;codecs=opus' }),
      uploadBlob: async (_target, _blob, onProgress) => onProgress(100),
    });

    await transport.transcribe(audio, () => undefined);

    expect(request).toHaveBeenNthCalledWith(
      1,
      '/api/v1/private-vents/audio/uploads',
      expect.objectContaining({
        body: JSON.stringify({
          content_type: 'audio/webm',
          size_bytes: 17,
        }),
      }),
    );
  });

  it('uploads the native recording bytes and reports progress', async () => {
    const request = jest
      .fn()
      .mockResolvedValueOnce({
        attempt_id: 'attempt-native',
        upload_url: 'http://127.0.0.1:9000/upload',
        method: 'PUT',
        headers: { 'Content-Type': 'audio/m4a' },
        expires_at: '2026-11-15T10:10:00Z',
      })
      .mockResolvedValueOnce(reflection) as unknown as AuthenticatedRequest;
    const preparedFile = {
      uri: 'file:///cache/prepared-voice.m4a',
      sizeBytes: 4096,
      cleanup: jest.fn().mockResolvedValue(undefined),
    };
    const prepareNativeFile = jest.fn().mockResolvedValue(preparedFile);
    const uploadNativeFile = jest.fn().mockResolvedValue(undefined);
    const transport = createPrivateVentVoiceTransport(request, {
      platform: 'native',
      prepareNativeFile,
      uploadNativeFile,
    });
    const progress: number[] = [];

    await transport.transcribe(audio, (percent) => progress.push(percent));

    expect(prepareNativeFile).toHaveBeenCalledWith({
      uri: audio.uri,
      contentType: audio.content_type,
    });
    expect(uploadNativeFile).toHaveBeenCalledWith({
      file: preparedFile,
      target: expect.objectContaining({ attempt_id: 'attempt-native' }),
      contentType: audio.content_type,
    });
    expect(preparedFile.cleanup).toHaveBeenCalledTimes(1);
    expect(progress).toEqual([100]);
  });
});
