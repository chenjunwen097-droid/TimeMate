import {
  cacheDirectory,
  copyAsync,
  deleteAsync,
  FileSystemUploadType,
  getInfoAsync,
  uploadAsync,
} from 'expo-file-system/legacy';

export interface NativeUploadTarget {
  upload_url: string;
  method: string;
  headers: Record<string, string>;
}

export interface PreparedNativeFile {
  uri: string;
  sizeBytes: number;
  cleanup: () => Promise<void>;
}

function extensionForContentType(contentType: string): string {
  if (contentType === 'image/png') return 'png';
  if (contentType === 'image/webp') return 'webp';
  if (contentType === 'video/mp4') return 'mp4';
  if (contentType === 'video/quicktime') return 'mov';
  if (contentType === 'audio/m4a' || contentType === 'audio/mp4') return 'm4a';
  if (contentType === 'audio/webm') return 'webm';
  if (contentType === 'application/pdf') return 'pdf';
  return 'bin';
}

async function copyToCacheByDefault(
  uri: string,
  contentType: string,
): Promise<string> {
  if (!cacheDirectory) {
    throw new Error('Cache directory is unavailable');
  }
  const destination =
    `${cacheDirectory}timemate-upload-${Date.now()}-` +
    `${Math.random().toString(36).slice(2, 9)}.${extensionForContentType(contentType)}`;
  await copyAsync({ from: uri, to: destination });
  return destination;
}

export async function prepareNativeLocalFile({
  uri,
  contentType,
  copyToCache = copyToCacheByDefault,
  inspectFile = getInfoAsync,
  removeFile = deleteAsync,
}: {
  uri: string;
  contentType: string;
  copyToCache?: (uri: string, contentType: string) => Promise<string>;
  inspectFile?: (uri: string) => Promise<{ exists: boolean; size?: number }>;
  removeFile?: (uri: string) => Promise<void>;
}): Promise<PreparedNativeFile> {
  const copiedUri = await copyToCache(uri, contentType);
  const info = await inspectFile(copiedUri);
  if (!info.exists || !info.size || info.size <= 0) {
    await removeFile(copiedUri).catch(() => undefined);
    throw new Error('Local file is empty');
  }
  return {
    uri: copiedUri,
    sizeBytes: info.size,
    cleanup: async () => {
      await removeFile(copiedUri).catch(() => undefined);
    },
  };
}

export async function uploadNativeLocalFile({
  file,
  target,
  contentType,
  uploadFile = uploadAsync,
}: {
  file: PreparedNativeFile;
  target: NativeUploadTarget;
  contentType: string;
  uploadFile?: (
    url: string,
    fileUri: string,
    options: {
      httpMethod: 'POST' | 'PUT' | 'PATCH';
      uploadType: FileSystemUploadType;
      headers: Record<string, string>;
      mimeType: string;
    },
  ) => Promise<{ status: number; body: string }>;
}): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const result = await Promise.race([
    uploadFile(target.upload_url, file.uri, {
      httpMethod: target.method as 'POST' | 'PUT' | 'PATCH',
      uploadType: FileSystemUploadType.BINARY_CONTENT,
      headers: target.headers,
      mimeType: contentType,
    }),
    new Promise<never>((_resolve, reject) => {
      timer = setTimeout(
        () => reject(new Error('Media upload timed out')),
        120_000,
      );
    }),
  ]).finally(() => clearTimeout(timer));
  if (result.status < 200 || result.status >= 300) {
    throw new Error(`Media upload failed with ${result.status}`);
  }
}
