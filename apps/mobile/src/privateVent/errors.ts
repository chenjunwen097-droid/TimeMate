import { AuthApiError } from '@/auth/authClient';

export function privateVentTranscriptionErrorMessage(error: unknown): string {
  if (error instanceof AuthApiError) {
    if (error.status === 401) {
      return '登录状态已失效，请返回登录后重新录制。录音仍保留到重试窗口结束。';
    }
    if (error.code === 'audio_not_uploaded') {
      return '录音没有成功上传。请检查 USB 连接后重新上传，已经输入的文字不会被清空。';
    }
    if (error.status === 502 || error.status === 503) {
      return '语音转写服务暂时不可用。录音已保留，可以稍后重新上传。';
    }
    if (error.status === 410) {
      return '这段录音的重试时间已经结束，请重新录制一次。';
    }
  }
  if (error instanceof Error) {
    if (error.message.startsWith('Audio upload failed')) {
      return '录音文件没有成功上传。请检查网络后重试，录音仍会保留。';
    }
    if (error.message.includes('Recorded audio could not be read')) {
      return '无法读取刚录好的音频。请重新录制一次。';
    }
  }
  return '暂时无法连接转写服务。请检查 USB 连接和网络后重试，录音仍会保留。';
}
