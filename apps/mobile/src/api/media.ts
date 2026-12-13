import type { AuthenticatedRequest } from './client';

export type MediaKind = 'image' | 'video' | 'voice' | 'file';

export interface MediaUploadTarget {
  object_key: string;
  upload_url: string;
  method: 'PUT';
  headers: Record<string, string>;
}

export function createMediaUpload(
  request: AuthenticatedRequest,
  payload: {
    kind: MediaKind;
    content_type: string;
    size_bytes: number;
    file_name: string;
  },
): Promise<MediaUploadTarget> {
  return request<MediaUploadTarget>('/api/v1/media/uploads', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function uploadMediaBlob(
  target: MediaUploadTarget,
  blob: Blob,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const upload = new XMLHttpRequest();
    upload.timeout = 120_000;
    upload.open(target.method, target.upload_url);
    Object.entries(target.headers).forEach(([name, value]) => {
      upload.setRequestHeader(name, value);
    });
    upload.onerror = () => reject(new Error('Media upload failed'));
    upload.ontimeout = () => reject(new Error('Media upload timed out'));
    upload.onabort = () => reject(new Error('Media upload was cancelled'));
    upload.onload = () => {
      if (upload.status >= 200 && upload.status < 300) {
        resolve();
      } else {
        reject(new Error(`Media upload failed with ${upload.status}`));
      }
    };
    upload.send(blob);
  });
}
