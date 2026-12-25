import type { AuthTokens } from '../contracts/api';

export interface TokenStorage {
  getTokens: () => Promise<AuthTokens | null>;
  setTokens: (tokens: AuthTokens) => Promise<void>;
  clearTokens: () => Promise<void>;
}

export function createMemoryTokenStorage(initial: AuthTokens | null = null): TokenStorage {
  let tokens: AuthTokens | null = initial;
  return {
    getTokens: async () => tokens,
    setTokens: async (next) => {
      tokens = next;
    },
    clearTokens: async () => {
      tokens = null;
    },
  };
}

export interface HttpRequest {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  url: string;
  headers: Record<string, string>;
  body?: unknown;
}

export interface HttpResponse<T = unknown> {
  status: number;
  data: T;
}

export type HttpTransport = (req: HttpRequest) => Promise<HttpResponse<unknown>>;

export interface ApiRequestOptions {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  body?: unknown;
  headers?: Record<string, string>;
  idempotent?: boolean;
  idempotencyKey?: string;
  skipAuth?: boolean;
}

export class ApiError extends Error {
  readonly status: number;
  readonly data: unknown;

  constructor(status: number, message: string, data?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

export interface ApiClient {
  request: <T = unknown>(options: ApiRequestOptions) => Promise<T>;
  /** Refresh (single-flight) and return the fresh access token, or null. */
  refreshAccessToken: (failedAccessToken?: string) => Promise<string | null>;
}

export interface ApiClientConfig {
  baseUrl: string;
  tokenStorage: TokenStorage;
  transport?: HttpTransport;
  refreshTokens: (refreshToken: string) => Promise<AuthTokens>;
  onAuthExpired?: () => void;
  getSessionGeneration?: () => number;
}

let keyCounter = 0;

function generateIdempotencyKey(): string {
  keyCounter += 1;
  return `tm-${Date.now().toString(36)}-${keyCounter.toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 8)}`;
}

const defaultFetchTransport: HttpTransport = async (
  req: HttpRequest,
): Promise<HttpResponse<unknown>> => {
  const response = await fetch(req.url, {
    method: req.method,
    headers: req.headers,
    body: req.body !== undefined ? JSON.stringify(req.body) : undefined,
  });
  const text = await response.text();
  const data = text ? (JSON.parse(text) as unknown) : undefined;
  return { status: response.status, data };
};

export function createApiClient(config: ApiClientConfig): ApiClient {
  const transport = config.transport ?? defaultFetchTransport;
  const normalizedBaseUrl = config.baseUrl.replace(/\/+$/, '');
  const getGeneration = config.getSessionGeneration ?? (() => 0);
  let inflightRefresh: { generation: number; promise: Promise<AuthTokens> } | null = null;

  const requireCurrentSession = (generation: number) => {
    if (generation !== getGeneration()) throw new Error('Authentication session changed');
  };

  const runSingleFlightRefresh = async (generation: number, failedAccessToken?: string): Promise<AuthTokens> => {
    requireCurrentSession(generation);
    if (inflightRefresh?.generation === generation) {
      return inflightRefresh.promise;
    }

    const promise = (async () => {
      const current = await config.tokenStorage.getTokens();
      requireCurrentSession(generation);
      if (
        failedAccessToken &&
        current?.accessToken &&
        current.accessToken !== failedAccessToken
      ) {
        return current;
      }
      if (!current?.refreshToken) {
        await config.tokenStorage.clearTokens();
        requireCurrentSession(generation);
        config.onAuthExpired?.();
        throw new ApiError(401, 'Missing refresh token');
      }

      try {
        const nextTokens = await config.refreshTokens(current.refreshToken);
        requireCurrentSession(generation);
        await config.tokenStorage.setTokens(nextTokens);
        requireCurrentSession(generation);
        return nextTokens;
      } catch (err) {
        // Only a definitive credential rejection (401) clears tokens and
        // forces logout. Refresh 409 means a concurrent winner is rotating
        // tokens; network failures and 5xx say nothing about credential
        // validity — clearing there would log the user out for going
        // through a tunnel (BUG-014).
        if (generation === getGeneration() && err instanceof ApiError && err.status === 401) {
          await config.tokenStorage.clearTokens();
          requireCurrentSession(generation);
          config.onAuthExpired?.();
        }
        throw err;
      }
    })();
    inflightRefresh = { generation, promise };
    try {
      return await promise;
    } finally {
      if (inflightRefresh?.promise === promise) inflightRefresh = null;
    }
  };

  const execute = async <T>(
    options: ApiRequestOptions,
    isRetry: boolean,
    generation: number,
    resolvedIdempotencyKey?: string,
  ): Promise<T> => {
    const normalizedPath = options.path.startsWith('/') ? options.path : `/${options.path}`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...options.headers,
    };

    if (options.idempotent) {
      headers['Idempotency-Key'] =
        resolvedIdempotencyKey ?? options.idempotencyKey ?? generateIdempotencyKey();
    }

    let usedAccessToken: string | undefined;
    if (!options.skipAuth) {
      const tokens = await config.tokenStorage.getTokens();
      requireCurrentSession(generation);
      if (tokens?.accessToken) {
        usedAccessToken = tokens.accessToken;
        headers['Authorization'] = `Bearer ${tokens.accessToken}`;
      }
    }

    const res = await transport({
      method: options.method,
      url: `${normalizedBaseUrl}${normalizedPath}`,
      headers,
      body: options.body,
    });

    if (!options.skipAuth) requireCurrentSession(generation);
    if (res.status === 401 && !options.skipAuth && !isRetry) {
      await runSingleFlightRefresh(generation, usedAccessToken);
      return execute<T>(options, true, generation, headers['Idempotency-Key']);
    }

    if (res.status < 200 || res.status >= 300) {
      const detail =
        typeof res.data === 'object' &&
        res.data !== null &&
        typeof (res.data as { detail?: unknown }).detail === 'string'
          ? (res.data as { detail: string }).detail
          : `API request failed with status ${res.status}`;
      throw new ApiError(res.status, detail, res.data);
    }

    return res.data as T;
  };

  return {
    request: <T = unknown>(options: ApiRequestOptions) => execute<T>(options, false, getGeneration()),
    refreshAccessToken: async (failedAccessToken?: string) => {
      try {
        const tokens = await runSingleFlightRefresh(getGeneration(), failedAccessToken);
        return tokens.accessToken ?? null;
      } catch {
        return null;
      }
    },
  };
}
