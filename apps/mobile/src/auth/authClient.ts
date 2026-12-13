import { apiBaseUrl, fetchWithTimeout } from '@/api/client';

import { AuthResponse, AuthSession, AuthUser, ProfileChanges } from './types';

export class AuthApiError extends Error {
  readonly status: number;
  readonly code: string | null;

  constructor(status: number, message: string, code: string | null = null) {
    super(message);
    this.name = 'AuthApiError';
    this.status = status;
    this.code = code;
  }
}

async function errorDetails(
  response: Response,
): Promise<{ code: string | null; message: string }> {
  try {
    const payload = (await response.json()) as {
      error?: { code?: string; message?: string };
      detail?: string;
    };
    return {
      code: payload.error?.code ?? null,
      message: payload.error?.message || payload.detail || 'Request failed',
    };
  } catch {
    return { code: null, message: 'Request failed' };
  }
}

async function requestJson<T>(
  path: string,
  init: RequestInit = {},
  accessToken?: string,
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body) headers.set('Content-Type', 'application/json');
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);

  let response: Response;
  try {
    response = await fetchWithTimeout(`${apiBaseUrl}${path}`, { ...init, headers });
  } catch {
    throw new AuthApiError(0, 'Unable to connect to the server');
  }

  if (!response.ok) {
    const error = await errorDetails(response);
    throw new AuthApiError(response.status, error.message, error.code);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export function sessionFromAuthResponse(response: AuthResponse): AuthSession {
  return {
    accessToken: response.access_token,
    refreshToken: response.refresh_token,
  };
}

export const authApi = {
  register(nickname: string, email: string, password: string): Promise<AuthResponse> {
    return requestJson<AuthResponse>('/api/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify({ nickname, email, password }),
    });
  },

  login(email: string, password: string): Promise<AuthResponse> {
    return requestJson<AuthResponse>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },

  refresh(refreshToken: string): Promise<AuthResponse> {
    return requestJson<AuthResponse>('/api/v1/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
  },

  me(accessToken: string): Promise<AuthUser> {
    return requestJson<AuthUser>('/api/v1/auth/me', {}, accessToken);
  },

  updateProfile(accessToken: string, changes: ProfileChanges): Promise<AuthUser> {
    return requestJson<AuthUser>(
      '/api/v1/auth/me',
      {
        method: 'PATCH',
        body: JSON.stringify(changes),
      },
      accessToken,
    );
  },

  forgotPassword(email: string): Promise<{ message: string }> {
    return requestJson('/api/v1/auth/password/forgot', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  resetPassword(
    email: string,
    token: string,
    newPassword: string,
  ): Promise<{ message: string }> {
    return requestJson('/api/v1/auth/password/reset', {
      method: 'POST',
      body: JSON.stringify({ email, token, new_password: newPassword }),
    });
  },

  requestEmailVerification(email: string): Promise<{ message: string }> {
    return requestJson('/api/v1/auth/email-verification/request', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  confirmEmailVerification(
    email: string,
    code: string,
  ): Promise<{ message: string }> {
    return requestJson('/api/v1/auth/email-verification/confirm', {
      method: 'POST',
      body: JSON.stringify({ email, code }),
    });
  },

  changePassword(
    accessToken: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<AuthResponse> {
    return requestJson<AuthResponse>(
      '/api/v1/auth/me/password',
      {
        method: 'POST',
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
        }),
      },
      accessToken,
    );
  },

  deleteAccount(accessToken: string, password: string): Promise<void> {
    return requestJson<void>(
      '/api/v1/auth/me',
      { method: 'DELETE', body: JSON.stringify({ password }) },
      accessToken,
    );
  },

  logout(accessToken: string, refreshToken: string): Promise<void> {
    return requestJson<void>(
      '/api/v1/auth/logout',
      {
        method: 'POST',
        body: JSON.stringify({ refresh_token: refreshToken }),
      },
      accessToken,
    );
  },
};

export async function requestWithAuth<T>(
  path: string,
  session: AuthSession,
  init: RequestInit,
  refreshSingleFlight: (failedAccessToken: string) => Promise<AuthSession>,
): Promise<{ data: T; session: AuthSession }> {
  try {
    return {
      data: await requestJson<T>(path, init, session.accessToken),
      session,
    };
  } catch (error) {
    if (!(error instanceof AuthApiError) || error.status !== 401) throw error;
  }

  const refreshedSession = await refreshSingleFlight(session.accessToken);
  return {
    data: await requestJson<T>(path, init, refreshedSession.accessToken),
    session: refreshedSession,
  };
}
