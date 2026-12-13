import {
  accountErrorMessage,
  isValidEmailCode,
  validateNewPassword,
} from '@/auth/account';
import { authApi } from '@/auth/authClient';

describe('account validation', () => {
  it('accepts only 6-digit codes', () => {
    expect(isValidEmailCode('123456')).toBe(true);
    expect(isValidEmailCode('12345')).toBe(false);
    expect(isValidEmailCode('12345a')).toBe(false);
    expect(isValidEmailCode(' 123456 ')).toBe(true);
  });

  it('validates new password length and confirmation', () => {
    expect(validateNewPassword('short', 'short')).toMatch(/8/);
    expect(validateNewPassword('longenough1', 'different1')).toMatch(/不一致/);
    expect(validateNewPassword('longenough1', 'longenough1')).toBeNull();
  });

  it('maps account errors to gentle copy', () => {
    expect(accountErrorMessage({ status: 400 })).toMatch(/验证码/);
    expect(accountErrorMessage({ status: 429 })).toMatch(/稍后/);
    expect(accountErrorMessage({ status: 401 })).toMatch(/密码/);
  });
});

describe('account api', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  function mockFetch() {
    const fn = jest.fn(async (_url: unknown, _init?: RequestInit) => ({
      ok: true,
      status: 200,
      json: async () => ({ message: 'ok' }),
    }));
    global.fetch = fn as unknown as typeof fetch;
    return fn;
  }

  it('forgot/reset/verify hit account endpoints', async () => {
    const fn = mockFetch();
    await authApi.forgotPassword('a@example.com');
    await authApi.resetPassword('a@example.com', '123456', 'newpassword1');
    await authApi.requestEmailVerification('a@example.com');
    await authApi.confirmEmailVerification('a@example.com', '123456');
    const urls = fn.mock.calls.map((c) => String(c[0]));
    expect(urls[0]).toContain('/api/v1/auth/password/forgot');
    expect(urls[1]).toContain('/api/v1/auth/password/reset');
    expect(urls[2]).toContain('/api/v1/auth/email-verification/request');
    expect(urls[3]).toContain('/api/v1/auth/email-verification/confirm');
    const resetBody = JSON.parse(String((fn.mock.calls[1][1] as unknown as RequestInit).body));
    expect(resetBody).toEqual({
      email: 'a@example.com',
      token: '123456',
      new_password: 'newpassword1',
    });
  });

  it('change password and delete account send bearer token', async () => {
    const fn = mockFetch();
    await authApi.changePassword('tok', 'oldpassword1', 'newpassword1');
    await authApi.deleteAccount('tok', 'newpassword1');
    const changeInit = fn.mock.calls[0][1] as unknown as RequestInit;
    expect(String(fn.mock.calls[0][0])).toContain('/api/v1/auth/me/password');
    expect(new Headers(changeInit.headers).get('Authorization')).toBe('Bearer tok');
    const deleteInit = fn.mock.calls[1][1] as unknown as RequestInit;
    expect(deleteInit.method).toBe('DELETE');
    expect(String(fn.mock.calls[1][0])).toContain('/api/v1/auth/me');
  });
});
