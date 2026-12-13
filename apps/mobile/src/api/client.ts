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

/** I11: every network fetch is bounded; weak networks must not hang forever. */
export const DEFAULT_FETCH_TIMEOUT_MS = 45_000;

export async function fetchWithTimeout(
  input: string,
  init: RequestInit = {},
  timeoutMs: number = DEFAULT_FETCH_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const callerSignal = init.signal;
  const onCallerAbort = () => controller.abort();
  if (callerSignal) {
    if (callerSignal.aborted) controller.abort();
    else callerSignal.addEventListener('abort', onCallerAbort, { once: true });
  }
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    if (timedOut) {
      throw new Error(`Request timed out after ${timeoutMs}ms`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener('abort', onCallerAbort);
  }
}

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
    response = await fetchWithTimeout(
      `${apiBaseUrl}/api/v1/health`,
      { headers: { Accept: 'application/json' } },
      8_000,
    );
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
