/**
 * 登录/注册成功后的落点白名单：只允许站内已知路径，
 * 其余一律回「我的」（配对入口紧接着可见）。
 */
const ALLOWED_POST_LOGIN_REDIRECTS = new Set(['/mamai', '/profile', '/']);

export function resolvePostLoginRedirect(next: unknown): string {
  return typeof next === 'string' && ALLOWED_POST_LOGIN_REDIRECTS.has(next)
    ? next
    : '/profile';
}
