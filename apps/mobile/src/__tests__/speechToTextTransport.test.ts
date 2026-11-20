import type { AuthenticatedRequest } from '@/api/client';
import type { RecordedAudio } from '@/privateVent/types';
import { createSpeechToTextTransport } from '@/speechToText/transport';

const audio: RecordedAudio = {
  uri: 'file:///cache/capsule.m4a',
  content_type: 'audio/m4a',
  size_bytes: 4096,
  duration_ms: 12_000,
};

describe('Capsule speech-to-text transport', () => {
  it('uploads native recording bytes and returns only a transcript', async () => {
    const request = jest
      .fn()
      .mockResolvedValueOnce({
        attempt_id: 'speech-attempt-1',
        upload_url: 'http://127.0.0.1:9000/speech-upload',
        method: 'PUT',
        headers: { 'Content-Type': 'audio/m4a' },
        expires_at: '2026-11-15T10:10:00Z',
      })
      .mockResolvedValueOnce({ transcript: '只返回语音文字。' }) as unknown as AuthenticatedRequest;
    const preparedFile = {
      uri: 'file:///cache/prepared-capsule.m4a',
      sizeBytes: 4096,
      cleanup: jest.fn().mockResolvedValue(undefined),
    };
    const prepareNativeFile = jest.fn().mockResolvedValue(preparedFile);
    const uploadNativeFile = jest.fn().mockResolvedValue(undefined);
    const transport = createSpeechToTextTransport(request, {
      platform: 'native',
      prepareNativeFile,
      uploadNativeFile,
    });

    const result = await transport.transcribe(audio, () => undefined);

    expect(result).toEqual({ transcript: '只返回语音文字。' });
    expect(request).toHaveBeenNthCalledWith(
      1,
      '/api/v1/speech-to-text/uploads',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(prepareNativeFile).toHaveBeenCalledWith({
      uri: audio.uri,
      contentType: audio.content_type,
    });
    expect(uploadNativeFile).toHaveBeenCalledWith({
      file: preparedFile,
      target: expect.objectContaining({ attempt_id: 'speech-attempt-1' }),
      contentType: audio.content_type,
    });
    expect(preparedFile.cleanup).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenNthCalledWith(
      2,
      '/api/v1/speech-to-text/speech-attempt-1/transcribe',
      { method: 'POST' },
    );
  });
});
