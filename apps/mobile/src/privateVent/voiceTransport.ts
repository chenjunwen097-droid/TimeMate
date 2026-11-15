import type { AuthenticatedRequest } from '@/api/client';
import {
  requestPrivateAudioUpload,
  transcribePrivateAudio,
} from '@/api/privateVent';

import type {
  AudioUploadTarget,
  PrivateReflection,
  PrivateVentVoiceTransport,
  RecordedAudio,
} from './types';

type UploadFunction = (
  target: AudioUploadTarget,
  blob: Blob,
  onProgress: (percent: number) => void,
) => Promise<void>;

export function uploadBlobWithProgress(
  target: AudioUploadTarget,
  blob: Blob,
  onProgress: (percent: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open(target.method, target.upload_url);
    Object.entries(target.headers).forEach(([name, value]) => {
      request.setRequestHeader(name, value);
    });
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };
    request.onerror = () => reject(new Error('Audio upload failed'));
    request.onabort = () => reject(new Error('Audio upload was cancelled'));
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) {
        onProgress(100);
        resolve();
      } else {
        reject(new Error(`Audio upload failed with ${request.status}`));
      }
    };
    request.send(blob);
  });
}

export function createPrivateVentVoiceTransport(
  request: AuthenticatedRequest,
  {
    loadBlob = async (uri: string) => {
      const response = await fetch(uri);
      if (!response.ok && response.status !== 0) {
        throw new Error('Recorded audio could not be read');
      }
      return response.blob();
    },
    uploadBlob = uploadBlobWithProgress,
  }: {
    loadBlob?: (uri: string) => Promise<Blob>;
    uploadBlob?: UploadFunction;
  } = {},
): PrivateVentVoiceTransport {
  return {
    async transcribe(
      audio: RecordedAudio,
      onProgress: (percent: number) => void,
    ): Promise<PrivateReflection> {
      const blob = await loadBlob(audio.uri);
      const target = await requestPrivateAudioUpload(request, {
        content_type: audio.content_type,
        size_bytes: blob.size,
      });
      await uploadBlob(target, blob, onProgress);
      return transcribePrivateAudio(request, target.attempt_id);
    },
  };
}
