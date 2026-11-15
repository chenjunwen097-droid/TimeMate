import type { AuthenticatedRequest } from './client';
import type {
  AudioUploadTarget,
  PrivateReflection,
  PrivateVentTransport,
  RecordedAudio,
} from '@/privateVent/types';

export function createPrivateReflection(
  request: AuthenticatedRequest,
  text: string,
): Promise<PrivateReflection> {
  return request<PrivateReflection>('/api/v1/private-vents', {
    method: 'POST',
    body: JSON.stringify({ text }),
  });
}

export function createPrivateVentTransport(
  request: AuthenticatedRequest,
): PrivateVentTransport {
  return {
    createReflection: (text) => createPrivateReflection(request, text),
  };
}

export function requestPrivateAudioUpload(
  request: AuthenticatedRequest,
  audio: Pick<RecordedAudio, 'content_type' | 'size_bytes'>,
): Promise<AudioUploadTarget> {
  return request<AudioUploadTarget>('/api/v1/private-vents/audio/uploads', {
    method: 'POST',
    body: JSON.stringify({
      content_type: audio.content_type,
      size_bytes: audio.size_bytes,
    }),
  });
}

export function transcribePrivateAudio(
  request: AuthenticatedRequest,
  attemptId: string,
): Promise<PrivateReflection> {
  return request<PrivateReflection>(
    `/api/v1/private-vents/audio/${encodeURIComponent(attemptId)}/transcribe`,
    { method: 'POST' },
  );
}
