import { AuthApiError } from '@/auth/authClient';
import { privateVentTranscriptionErrorMessage } from '@/privateVent/errors';

describe('Private Vent transcription errors', () => {
  it('turns server failure codes into actionable user messages', () => {
    expect(
      privateVentTranscriptionErrorMessage(
        new AuthApiError(409, 'upload missing', 'audio_not_uploaded'),
      ),
    ).toContain('没有成功上传');
    expect(
      privateVentTranscriptionErrorMessage(
        new AuthApiError(502, 'provider failed', 'transcription_failed'),
      ),
    ).toContain('转写服务暂时不可用');
    expect(
      privateVentTranscriptionErrorMessage(
        new AuthApiError(401, 'login expired'),
      ),
    ).toContain('登录状态');
    expect(
      privateVentTranscriptionErrorMessage(new Error('network unavailable')),
    ).toContain('网络');
    expect(
      privateVentTranscriptionErrorMessage(
        new Error('Audio upload failed with 403'),
      ),
    ).toContain('录音文件没有成功上传');
  });
});
