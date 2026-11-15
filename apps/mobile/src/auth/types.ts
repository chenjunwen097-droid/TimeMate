export interface AuthUser {
  id: string;
  email: string;
  created_at: string;
}

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
}

export interface AuthResponse {
  access_token: string;
  refresh_token: string;
  token_type: 'bearer';
  user: AuthUser;
}
