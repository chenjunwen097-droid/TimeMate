import type { LocalMediaAsset } from './attachments';

export const CAMERA_MAX_VIDEO_SECONDS = 20;

export function cameraMediaFromCapture({
  kind,
  uri,
  fileName,
  durationMs,
  sizeBytes,
}: {
  kind: 'image' | 'video';
  uri: string;
  fileName: string | null;
  durationMs?: number;
  sizeBytes: number;
}): LocalMediaAsset {
  const inferredName = uri.split('/').pop()?.split('?')[0] || '';
  const resolvedName =
    fileName || inferredName || `${kind}-${Date.now()}.${kind === 'image' ? 'jpg' : 'mp4'}`;
  const suffix = resolvedName.split('.').pop()?.toLowerCase();
  const content_type =
    kind === 'image'
      ? suffix === 'png'
        ? 'image/png'
        : 'image/jpeg'
      : suffix === 'mov'
        ? 'video/quicktime'
        : 'video/mp4';
  return {
    kind,
    uri,
    content_type,
    file_name: resolvedName,
    size_bytes: Math.max(1, sizeBytes),
    ...(kind === 'video' && durationMs
      ? { duration_ms: Math.min(durationMs, CAMERA_MAX_VIDEO_SECONDS * 1000) }
      : {}),
  };
}
