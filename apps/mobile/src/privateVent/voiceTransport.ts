import { Platform } from 'react-native';

import { fetchWithTimeout, type AuthenticatedRequest } from '@/api/client';
import {
  requestPrivateAudioUpload,
  transcribePrivateAudio,
} from '@/api/privateVent';
import {
  prepareNativeLocalFile,
  uploadNativeLocalFile,
} from '@/media/nativeLocalFile';
import { readLocalFileBlob } from '@/media/readLocalFileBlob';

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

const supportedAudioTypes = new Set<RecordedAudio['content_type']>([
  'audio/aac',
  'audio/m4a',
  'audio/mp4',
  'audio/mpeg',
  'audio/wav',
  'audio/webm',
  'audio/x-wav',
]);

function normalizedMimeType(
  blobType: string,
  fallback: RecordedAudio['content_type'],
): RecordedAudio['content_type'] {
  const mimeType = blobType.split(';', 1)[0].trim().toLowerCase();
  return supportedAudioTypes.has(mimeType as RecordedAudio['content_type'])
    ? (mimeType as RecordedAudio['content_type'])
    : fallback;
}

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

export function createPrivateVentVoiceTransport(
  request: AuthenticatedRequest,
  {
    platform = Platform.OS === 'web' ? 'web' : 'native',
    loadBlob = async (uri: string) => {
      const response = await fetchWithTimeout(uri, {}, 30_000);
      if (!response.ok && response.status !== 0) {
        throw new Error('Recorded audio could not be read');
      }
      return response.blob();
    },
    uploadBlob = uploadBlobWithProgress,
    prepareNativeFile = prepareNativeLocalFile,
    uploadNativeFile = uploadNativeLocalFile,
  }: {
    platform?: 'web' | 'native';
    loadBlob?: (uri: string) => Promise<Blob>;
    uploadBlob?: UploadFunction;
    prepareNativeFile?: typeof prepareNativeLocalFile;
    uploadNativeFile?: typeof uploadNativeLocalFile;
  } = {},
): PrivateVentVoiceTransport {
  return {
    async transcribe(
      audio: RecordedAudio,
      onProgress: (percent: number) => void,
    ): Promise<PrivateReflection> {
      if (platform === 'native') {
        const file = await prepareNativeFile({
          uri: audio.uri,
          contentType: audio.content_type,
        });
        try {
          const target = await requestPrivateAudioUpload(request, {
            content_type: audio.content_type,
            size_bytes: file.sizeBytes,
          });
          await uploadNativeFile({
            file,
            target,
            contentType: audio.content_type,
          });
          onProgress(100);
          return await transcribePrivateAudio(request, target.attempt_id);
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
      const contentType = normalizedMimeType(blob.type, audio.content_type);
      const target = await requestPrivateAudioUpload(request, {
        content_type: contentType,
        size_bytes: blob.size,
      });
      await uploadBlob(target, blob, onProgress);
      return transcribePrivateAudio(request, target.attempt_id);
    },
  };
}
