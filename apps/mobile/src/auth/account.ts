export function isValidEmailCode(code: string): boolean {
  return /^\d{6}$/.test(code.trim());
}

export function validateNewPassword(
  password: string,
  confirmation: string,
): string | null {
  if (password.length < 8) return '新密码至少需要 8 个字符';
  if (password.length > 128) return '新密码不能超过 128 个字符';
  if (password !== confirmation) return '两次输入的新密码不一致';
  return null;
}

export function accountErrorMessage(error: unknown): string {
  const status =
    typeof error === 'object' && error !== null && 'status' in error
      ? Number((error as { status: unknown }).status)
      : 0;
  if (status === 400) return '验证码不正确或已过期，请重新获取';
  if (status === 401) return '密码不正确，请再确认一次';
  if (status === 429) return '操作太频繁了，请稍后再试';
  if (status === 422) return '请检查邮箱和输入内容';
  return '操作没有完成，请稍后重试';
}
