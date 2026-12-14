import type { AuthStatus } from '@/auth/AuthContext';
import type { CoupleStatus } from '@/couples/CoupleContext';

export interface RootGuards {
  /** App 主界面（tabs 等）是否可达：访客、已登录未配对、已配对都可进。 */
  canEnterApp: boolean;
  /** 配对页是否可达：仅已登录未配对（从「我的」进入，不再强制跳转）。 */
  needsPairing: boolean;
  /** 登录/注册页是否可达：未登录（含访客态）可达，已登录不可停留。 */
  canAccessAuth: boolean;
  /** 已登录用户落到登录页时的重定向目标：默认回「我的」，next 白名单可改。 */
  authRedirect: string;
}

export function resolveRootGuards({
  authStatus,
  guestMode,
  coupleStatus,
  postLoginRedirect = '/profile',
}: {
  authStatus: AuthStatus;
  guestMode: boolean;
  coupleStatus: CoupleStatus;
  postLoginRedirect?: string;
}): RootGuards {
  const authenticated = authStatus === 'authenticated';
  const paired = authenticated && coupleStatus === 'paired';
  return {
    canEnterApp: authenticated || guestMode,
    needsPairing: authenticated && !paired,
    canAccessAuth: !authenticated,
    authRedirect: postLoginRedirect,
  };
}
