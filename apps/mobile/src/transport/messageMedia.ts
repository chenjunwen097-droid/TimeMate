import { getConfiguredAuthClient } from '../auth/authClient';
import { captureSession } from '../auth/sessionGeneration';

export async function signMessageMedia(messageId: string): Promise<string> {
  if (messageId.startsWith('local-')) throw new Error('No server media for local messages');
  const client = getConfiguredAuthClient();
  const isCurrent = captureSession();
  if (!client) throw new Error('Media service unavailable');
  const response = await client.apiClient.request<{ url: string }>({
    method: 'POST',
    path: '/api/v1/media/presign',
    body: { message_id: messageId },
  });
  if (!isCurrent()) throw new Error('Authentication session changed');
  const url = new URL(response.url);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('Invalid media URL');
  }
  return response.url;
}
