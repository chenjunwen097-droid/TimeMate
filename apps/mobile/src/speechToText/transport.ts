import { Platform } from 'react-native';

import {
  requestSpeechAudioUpload,
  transcribeSpeechAudio,
} from '@/api/speechToText';
import { fetchWithTimeout, type AuthenticatedRequest } from '@/api/client';
import {
  prepareNativeLocalFile,
  uploadNativeLocalFile,
} from '@/media/nativeLocalFile';
import { readLocalFileBlob } from '@/media/readLocalFileBlob';
import type { AudioUploadTarget } from '@/privateVent/types';
import type { SpeechToTextTransport } from './types';

export function uploadBlobWithProgress(
  target: AudioUploadTarget,
  blob: Blob,
  onProgress: (percent: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.timeout = 120_000;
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
    request.ontimeout = () => reject(new Error('Audio upload timed out'));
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

export function createSpeechToTextTransport(
  request: AuthenticatedRequest,
  {
    platform = Platform.OS === 'web' ? 'web' : 'native',
    loadBlob = async (uri: string) =>
      (await fetchWithTimeout(uri, {}, 30_000)).blob(),
    uploadBlob = uploadBlobWithProgress,
    prepareNativeFile = prepareNativeLocalFile,
    uploadNativeFile = uploadNativeLocalFile,
  }: {
    platform?: 'web' | 'native';
    loadBlob?: (uri: string) => Promise<Blob>;
    uploadBlob?: (
      target: AudioUploadTarget,
      blob: Blob,
      onProgress: (percent: number) => void,
    ) => Promise<void>;
    prepareNativeFile?: typeof prepareNativeLocalFile;
    uploadNativeFile?: typeof uploadNativeLocalFile;
  } = {},
): SpeechToTextTransport {
  return {
    async transcribe(audio, onProgress) {
      if (platform === 'native') {
        const file = await prepareNativeFile({
          uri: audio.uri,
          contentType: audio.content_type,
        });
        try {
          const target = await requestSpeechAudioUpload(request, {
            content_type: audio.content_type,
            size_bytes: file.sizeBytes,
          });
          await uploadNativeFile({
            file,
            target,
            contentType: audio.content_type,
          });
          onProgress(100);
          return await transcribeSpeechAudio(request, target.attempt_id);
        } finally {
          await file.cleanup();
        }
      }

      const blob = await readLocalFileBlob({
        uri: audio.uri,
        contentType: audio.content_type,
        sizeBytes: audio.size_bytes,
        fetchBlob: loadBlob,
      });
      const target = await requestSpeechAudioUpload(request, {
        content_type: audio.content_type,
        size_bytes: blob.size,
      });
      await uploadBlob(target, blob, onProgress);
      return transcribeSpeechAudio(request, target.attempt_id);
    },
  };
}
