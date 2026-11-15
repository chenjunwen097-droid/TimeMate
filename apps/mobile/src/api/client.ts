import { Platform } from 'react-native';

export type AuthenticatedRequest = <T>(
  path: string,
  init?: RequestInit,
) => Promise<T>;

export interface BackendHealth {
  status: 'ok';
  service: string;
  version: string;
}

const defaultApiBaseUrl =
  Platform.OS === 'android' ? 'http://10.0.2.2:8000' : 'http://127.0.0.1:8000';
const configuredApiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL?.trim();

export const apiBaseUrl = (configuredApiBaseUrl || defaultApiBaseUrl).replace(/\/+$/, '');

export class BackendHealthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackendHealthError';
  }
}

function isBackendHealth(value: unknown): value is BackendHealth {
  if (!value || typeof value !== 'object') return false;
  const health = value as Partial<BackendHealth>;
  return (
    health.status === 'ok' &&
    typeof health.service === 'string' &&
    typeof health.version === 'string'
  );
}

export async function checkBackendHealth(): Promise<BackendHealth> {
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl}/api/v1/health`, {
      headers: { Accept: 'application/json' },
    });
  } catch {
    throw new BackendHealthError('Backend could not be reached');
  }

  if (!response.ok) {
    throw new BackendHealthError(`Backend health check failed with ${response.status}`);
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new BackendHealthError('Backend health response was not valid JSON');
  }

  if (!isBackendHealth(payload)) {
    throw new BackendHealthError('Backend health response had an unexpected shape');
  }

  return payload;
}
