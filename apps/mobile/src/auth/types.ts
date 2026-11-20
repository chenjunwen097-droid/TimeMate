export type AvatarKey =
  | 'lavender'
  | 'peach'
  | 'mint'
  | 'sky'
  | 'sun'
  | 'rose';

export type Gender = 'female' | 'male' | 'non_binary' | 'prefer_not_to_say';

export interface AuthUser {
  id: string;
  email: string;
  nickname: string;
  avatar_key: AvatarKey;
  gender: Gender | null;
  created_at: string;
}

export interface ProfileChanges {
  nickname?: string;
  avatar_key?: AvatarKey;
  gender?: Gender | null;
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
