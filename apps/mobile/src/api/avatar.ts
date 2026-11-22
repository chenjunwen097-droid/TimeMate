import type { AuthenticatedRequest } from './client';
import type { MediaUploadTarget } from './media';
import { uploadLocalMedia } from '@/media/uploadLocalMedia';

export async function uploadAvatarImage(
  request: AuthenticatedRequest,
  image: {
    uri: string;
    contentType: string;
    sizeBytes: number;
    fileName: string;
  },
): Promise<string> {
  const uploaded = await uploadLocalMedia(request, {
    kind: 'image',
    uri: image.uri,
    contentType: image.contentType,
    sizeBytes: image.sizeBytes,
    fileName: image.fileName,
    createUploadTarget: (req, payload) =>
      req<MediaUploadTarget>('/api/v1/auth/me/avatar-upload', {
        method: 'POST',
        body: JSON.stringify({
          content_type: payload.content_type,
          size_bytes: payload.size_bytes,
          file_name: payload.file_name,
        }),
      }),
  });
  return uploaded.object_key;
}
