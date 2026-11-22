import { Platform } from 'react-native';

import type { AuthenticatedRequest } from '@/api/client';
import {
  createMediaUpload,
  type MediaKind,
  uploadMediaBlob,
} from '@/api/media';
import {
  prepareNativeLocalFile,
  uploadNativeLocalFile,
} from './nativeLocalFile';
import { readLocalFileBlob } from './readLocalFileBlob';

export interface UploadedLocalMedia {
  object_key: string;
  content_type: string;
  file_name: string;
  size_bytes: number;
  duration_ms?: number;
}

export async function uploadLocalMedia(
  request: AuthenticatedRequest,
  {
    kind,
    uri,
    contentType,
    fileName,
    sizeBytes,
    durationMs,
    platform = Platform.OS === 'web' ? 'web' : 'native',
    copyToCache,
    prepareNativeFile = prepareNativeLocalFile,
    fetchFile,
    uploadBlob = uploadMediaBlob,
    uploadNativeFile = uploadNativeLocalFile,
    createUploadTarget = createMediaUpload,
  }: {
    kind: MediaKind;
    uri: string;
    contentType: string;
    fileName: string;
    sizeBytes: number;
    durationMs?: number;
    platform?: 'web' | 'native';
    copyToCache?: (uri: string, contentType: string) => Promise<string>;
    prepareNativeFile?: typeof prepareNativeLocalFile;
    fetchFile?: Parameters<typeof readLocalFileBlob>[0]['fetchBlob'];
    uploadNativeFile?: typeof uploadNativeLocalFile;
    createUploadTarget?: typeof createMediaUpload;
    uploadBlob?: (
      target: {
        object_key: string;
        upload_url: string;
        method: 'PUT';
        headers: Record<string, string>;
      },
      blob: Blob,
    ) => Promise<void>;
  },
): Promise<UploadedLocalMedia> {
  if (platform === 'native') {
    const file = await prepareNativeFile({
      uri,
      contentType,
      copyToCache: copyToCache ?? undefined,
    });
    try {
      const target = await createUploadTarget(request, {
        kind,
        content_type: contentType,
        size_bytes: file.sizeBytes,
        file_name: fileName,
      });
      await uploadNativeFile({
        file,
        target,
        contentType,
      });
      return {
        object_key: target.object_key,
        content_type: contentType,
        file_name: fileName,
        size_bytes: file.sizeBytes,
        ...(durationMs ? { duration_ms: durationMs } : {}),
      };
    } finally {
      await file.cleanup();
    }
  }

  const blob = await readLocalFileBlob({
    uri,
    contentType,
    sizeBytes,
    fetchBlob: fetchFile,
  });
  const target = await createUploadTarget(request, {
    kind,
    content_type: contentType,
    size_bytes: blob.size,
    file_name: fileName,
  });
  await uploadBlob(target, blob);
  return {
    object_key: target.object_key,
    content_type: contentType,
    file_name: fileName,
    size_bytes: blob.size,
    ...(durationMs ? { duration_ms: durationMs } : {}),
  };
}
