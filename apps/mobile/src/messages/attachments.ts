import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { File } from 'expo-file-system';

import type { AuthenticatedRequest } from '@/api/client';
import type { MediaKind } from '@/api/media';
import { uploadLocalMedia } from '@/media/uploadLocalMedia';
import type { MessageType } from './transport';

export interface UploadedAttachment {
  message_type: MessageType;
  metadata: Record<string, unknown>;
}

export interface LocalMediaAsset {
  kind: 'image' | 'video';
  uri: string;
  content_type: string;
  file_name: string;
  size_bytes: number;
  duration_ms?: number;
}

export class MediaPermissionError extends Error {
  constructor(readonly scope: 'library' | 'camera') {
    super(`${scope} permission denied`);
    this.name = 'MediaPermissionError';
  }
}

function mimeExtension(mimeType: string): string {
  if (mimeType === 'image/png') return 'png';
  if (mimeType === 'image/webp') return 'webp';
  if (mimeType === 'video/mp4') return 'mp4';
  if (mimeType === 'video/quicktime') return 'mov';
  if (mimeType === 'audio/m4a' || mimeType === 'audio/mp4') return 'm4a';
  return 'jpg';
}

async function uploadLocalFile(
  request: AuthenticatedRequest,
  {
    kind,
    uri,
    contentType,
    fileName,
    sizeBytes,
    durationMs,
  }: {
    kind: MediaKind;
    uri: string;
    contentType: string;
    fileName: string;
    sizeBytes: number;
    durationMs?: number;
  },
): Promise<UploadedAttachment> {
  const uploaded = await uploadLocalMedia(request, {
    kind,
    uri,
    contentType,
    fileName,
    sizeBytes,
    durationMs,
  });
  return {
    message_type: kind,
    metadata: {
      ...uploaded,
    },
  };
}

export async function pickMediaLibraryAssets(): Promise<LocalMediaAsset[]> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) throw new MediaPermissionError('library');
  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images', 'videos'],
    allowsMultipleSelection: true,
    orderedSelection: true,
    selectionLimit: 9,
    quality: 0.72,
  });
  if (picked.canceled) return [];
  return picked.assets.map((asset) => {
    const kind = asset.type === 'video' ? 'video' : 'image';
    const contentType =
      asset.mimeType || (kind === 'image' ? 'image/jpeg' : 'video/mp4');
    return {
      kind,
      uri: asset.uri,
      content_type: contentType,
      file_name:
        asset.fileName ||
        `${kind}-${Date.now()}.${mimeExtension(contentType)}`,
      size_bytes: asset.fileSize ?? new File(asset.uri).size ?? 1,
      ...(asset.duration ? { duration_ms: asset.duration } : {}),
    };
  });
}

export async function pickFileAttachment(
  request: AuthenticatedRequest,
): Promise<UploadedAttachment | null> {
  const picked = await DocumentPicker.getDocumentAsync({
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (picked.canceled) return null;
  const asset = picked.assets[0];
  return uploadLocalFile(request, {
    kind: 'file',
    uri: asset.uri,
    contentType: asset.mimeType || 'application/pdf',
    fileName: asset.name,
    sizeBytes: asset.size ?? new File(asset.uri).size ?? 1,
  });
}

export function uploadMediaAsset(
  request: AuthenticatedRequest,
  asset: LocalMediaAsset,
): Promise<UploadedAttachment> {
  return uploadLocalFile(request, {
    kind: asset.kind,
    uri: asset.uri,
    contentType: asset.content_type,
    fileName: asset.file_name,
    sizeBytes: asset.size_bytes,
    durationMs: asset.duration_ms,
  });
}

export function uploadVoiceAttachment(
  request: AuthenticatedRequest,
  audio: {
    uri: string;
    content_type: string;
    size_bytes: number;
    duration_ms: number;
  },
): Promise<UploadedAttachment> {
  return uploadLocalFile(request, {
    kind: 'voice',
    uri: audio.uri,
    contentType: audio.content_type,
    fileName: `voice-${Date.now()}.m4a`,
    sizeBytes: audio.size_bytes,
    durationMs: audio.duration_ms,
  });
}
