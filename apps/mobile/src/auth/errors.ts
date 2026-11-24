import { AuthApiError } from './authClient';

export function authenticationErrorMessage(error: unknown): string {
  if (error instanceof AuthApiError) {
    if (error.status === 0) return '暂时无法连接服务器，请稍后重试';
    if (error.status === 401) return '邮箱或密码不正确';
    if (error.status === 409) return '这个邮箱已经注册过了';
    if (error.status === 422) return '请检查邮箱格式，并确保密码至少 8 个字符';
  }
  return '操作没有完成，请稍后重试';
}
