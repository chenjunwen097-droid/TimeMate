import { AuthApiError } from '@/auth/authClient';

export function pairingErrorMessage(error: unknown): string {
  if (!(error instanceof AuthApiError)) {
    return '暂时无法完成配对，请稍后重试。';
  }

  switch (error.code) {
    case 'invitation_expired':
      return '这个邀请已过期，请让对方重新生成邀请码。';
    case 'invitation_not_found':
      return '没有找到这个邀请码，请检查六位数字。';
    case 'invitation_reused':
      return '这个邀请已经被使用，请让对方重新生成邀请码。';
    case 'self_invitation':
      return '不能兑换自己创建的邀请码。';
    case 'user_already_paired':
    case 'inviter_already_paired':
      return '其中一方已经完成配对，请刷新后查看状态。';
    case 'invitation_already_active':
      return '你已经有一个有效邀请，请先使用或等待它过期。';
    default:
      return error.status === 0
        ? '暂时无法连接服务器，请稍后重试。'
        : '邀请码暂时无法兑换，请稍后重试。';
  }
}
