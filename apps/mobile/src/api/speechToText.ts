import type { AuthenticatedRequest } from './client';
import type { AudioUploadTarget, RecordedAudio } from '@/privateVent/types';
import type { SpeechTranscript } from '@/speechToText/types';

export function requestSpeechAudioUpload(
  request: AuthenticatedRequest,
  audio: Pick<RecordedAudio, 'content_type' | 'size_bytes'>,
): Promise<AudioUploadTarget> {
  return request<AudioUploadTarget>('/api/v1/speech-to-text/uploads', {
    method: 'POST',
    body: JSON.stringify({
      content_type: audio.content_type,
      size_bytes: audio.size_bytes,
    }),
  });
}

export function transcribeSpeechAudio(
  request: AuthenticatedRequest,
  attemptId: string,
): Promise<SpeechTranscript> {
  return request<SpeechTranscript>(
    `/api/v1/speech-to-text/${encodeURIComponent(attemptId)}/transcribe`,
    { method: 'POST' },
  );
}
