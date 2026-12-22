import { describe, expect, it } from '@jest/globals';
import { transcribeServerVoiceMessage } from '../src/media/transcribeClient';

describe('partner voice transcription', () => {
  it('presigns download by message_id then transcribes the signed url', async () => {
    const calls: Array<{ path: string; body?: unknown }> = [];
    const text = await transcribeServerVoiceMessage('msg-1', 8, {
      request: async (options) => {
        calls.push({ path: options.path, body: options.body });
        if (options.path === '/api/v1/media/presign') {
          return { url: 'https://media.example/voice.m4a?sig=1' } as never;
        }
        return { text: '晚安' } as never;
      },
      readBase64: async (uri) => {
        expect(uri).toContain('voice.m4a');
        return 'AAAA';
      },
    });
    expect(text).toBe('晚安');
    expect(calls[0]).toEqual({
      path: '/api/v1/media/presign',
      body: { message_id: 'msg-1' },
    });
    expect(calls[1].path).toBe('/api/v1/media/transcribe');
  });

  it('throws honestly when presign returns no url', async () => {
    await expect(
      transcribeServerVoiceMessage('msg-2', 8, {
        request: async () => ({}) as never,
        readBase64: async () => 'AAAA',
      }),
    ).rejects.toThrow();
  });
});
