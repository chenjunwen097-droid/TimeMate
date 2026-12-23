import { getConfiguredAuthClient } from '../auth/authClient';
import type { ApiRequestOptions } from '../transport/apiClient';

export interface TranscribeDeps {
  readBase64: (uri: string) => Promise<string>;
  request: (options: ApiRequestOptions) => Promise<{ text?: string }>;
}

function formatOf(uri: string): 'm4a' | 'wav' | 'mp3' {
  const ext = uri.split('?')[0].split('.').pop()?.toLowerCase();
  return ext === 'wav' || ext === 'mp3' ? ext : 'm4a';
}

async function defaultReadBase64(uri: string): Promise<string> {
  const res = await fetch(uri);
  if (!res.ok) throw new Error(`audio download failed: ${res.status}`);
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read audio failed'));
    reader.onload = () => {
      const result = String(reader.result ?? '');
      resolve(result.slice(result.indexOf(',') + 1));
    };
    reader.readAsDataURL(blob);
  });
}

/**
 * Transcribe a local (or presigned-URL) voice recording via the backend
 * cloud STT endpoint. Throws when unavailable so callers can keep honest
 * copy instead of showing a fabricated transcript.
 */
export async function transcribeAudioUri(
  uri: string,
  durationSec: number,
  deps?: TranscribeDeps,
): Promise<string> {
  const readBase64 = deps?.readBase64 ?? defaultReadBase64;
  const request =
    deps?.request ??
    ((options: ApiRequestOptions) => {
      const authClient = getConfiguredAuthClient();
      if (!authClient) throw new Error('STT requires sign-in');
      return authClient.apiClient.request<{ text?: string }>(options);
    });
  const audioBase64 = await readBase64(uri);
  const result = await request({
    method: 'POST',
    path: '/api/v1/media/transcribe',
    body: {
      audio_base64: audioBase64,
      format: formatOf(uri),
      duration_sec: Math.max(1, Math.min(60, Math.round(durationSec) || 1)),
    },
  });
  const text = result?.text?.trim();
  if (!text) throw new Error('empty transcript');
  return text;
}

/**
 * Transcribe a partner voice message stored on the server: presign a
 * short-lived download URL by message_id (backend enforces same-couple,
 * delivered, not recalled), then run cloud STT on it. Throws on any
 * failure so callers show honest copy instead of a fabricated transcript.
 */
export async function transcribeServerVoiceMessage(
  messageId: string,
  durationSec: number,
  deps?: TranscribeDeps,
): Promise<string> {
  const request =
    deps?.request ??
    ((options: ApiRequestOptions) => {
      const authClient = getConfiguredAuthClient();
      if (!authClient) throw new Error('STT requires sign-in');
      return authClient.apiClient.request<{ text?: string }>(options);
    });
  const presigned = (await request({
    method: 'POST',
    path: '/api/v1/media/presign',
    body: { message_id: messageId },
  })) as { url?: string };
  if (!presigned?.url) throw new Error('voice download unavailable');
  return transcribeAudioUri(presigned.url, durationSec, {
    readBase64: deps?.readBase64 ?? defaultReadBase64,
    request,
  });
}
