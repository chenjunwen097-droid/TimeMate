import { fetchWithTimeout } from '@/api/client';

export async function readLocalFileBlob({
  uri,
  contentType,
  sizeBytes,
  fetchBlob = async (value: string) => {
    const response = await fetchWithTimeout(value, {}, 30_000);
    if (!response.ok && response.status !== 0) {
      throw new Error('Local file could not be read');
    }
    return response.blob();
  },
}: {
  uri: string;
  contentType: string;
  sizeBytes: number;
  fetchBlob?: (uri: string) => Promise<Blob>;
}): Promise<Blob> {
  const blob = await fetchBlob(uri);
  if (blob.size === 0 && sizeBytes > 0) {
    throw new Error('Local file is empty');
  }
  return blob.type ? blob : new Blob([blob], { type: contentType });
}
