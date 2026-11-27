import type {
  ApiErrorBody,
  ApiErrorCode,
  AuthResult,
  AuthTokens,
  ClientApp,
  Locale,
  OtpRequestResult,
  User,
} from './types';

/** Where a client keeps its tokens (SecureStore on mobile, localStorage on web). */
export interface TokenStore {
  get(): Promise<AuthTokens | null>;
  set(tokens: AuthTokens | null): Promise<void>;
}

export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ApiErrorCode,
    message: string,
    public readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

export interface ApiClientOptions {
  baseUrl: string;
  app: ClientApp;
  tokens: TokenStore;
  fetch?: typeof fetch;
  /** Called when the session cannot be refreshed any more. */
  onSignedOut?: () => void;
}

export interface AdminUserList {
  items: User[];
  total: number;
}

export function createApiClient(options: ApiClientOptions) {
  const doFetch = options.fetch ?? fetch;
  const base = options.baseUrl.replace(/\/$/, '');
  let refreshing: Promise<AuthTokens | null> | null = null;

  async function raw(path: string, init: RequestInit, accessToken?: string): Promise<Response> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (init.body) headers['Content-Type'] = 'application/json';
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    try {
      return await doFetch(`${base}${path}`, { ...init, headers });
    } catch {
      throw new ApiClientError(0, 'internal_error', 'Network error');
    }
  }

  async function parse<T>(res: Response): Promise<T> {
    if (res.status === 204) return undefined as T;
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      const err = body as Partial<ApiErrorBody> | null;
      throw new ApiClientError(
        res.status,
        err?.code ?? 'internal_error',
        err?.message ?? res.statusText,
        err?.retryAfterSeconds,
      );
    }
    return body as T;
  }

  /** Concurrent 401s share one refresh call: refresh tokens are single-use. */
  function refresh(current: AuthTokens): Promise<AuthTokens | null> {
    refreshing ??= (async () => {
      try {
        const res = await raw('/auth/refresh', {
          method: 'POST',
          body: JSON.stringify({ refreshToken: current.refreshToken }),
        });
        if (!res.ok) {
          // Only a definite rejection signs the user out; a server hiccup does not.
          if (res.status === 401 || res.status === 403) {
            await options.tokens.set(null);
            options.onSignedOut?.();
          }
          return null;
        }
        const next = (await res.json()) as AuthTokens;
        await options.tokens.set(next);
        return next;
      } finally {
        refreshing = null;
      }
    })();
    return refreshing;
  }

  async function authed<T>(path: string, init: RequestInit = {}): Promise<T> {
    const tokens = await options.tokens.get();
    if (!tokens) throw new ApiClientError(401, 'unauthorized', 'Not signed in');
    let res = await raw(path, init, tokens.accessToken);
    if (res.status === 401) {
      const next = await refresh(tokens);
      if (!next) throw new ApiClientError(401, 'session_expired', 'Session expired');
      res = await raw(path, init, next.accessToken);
    }
    return parse<T>(res);
  }

  return {
    async requestOtp(phone: string): Promise<OtpRequestResult> {
      return parse(await raw('/auth/otp/request', { method: 'POST', body: JSON.stringify({ phone }) }));
    },

    async verifyOtp(phone: string, code: string, locale?: Locale): Promise<AuthResult> {
      const result = await parse<AuthResult>(
        await raw('/auth/otp/verify', {
          method: 'POST',
          body: JSON.stringify({ phone, code, app: options.app, locale }),
        }),
      );
      const { user: _user, ...tokens } = result;
      await options.tokens.set(tokens);
      return result;
    },

    async logout(): Promise<void> {
      const tokens = await options.tokens.get();
      await options.tokens.set(null);
      if (!tokens) return;
      await raw('/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ refreshToken: tokens.refreshToken }),
      }).catch(() => undefined);
    },

    async isSignedIn(): Promise<boolean> {
      return (await options.tokens.get()) !== null;
    },

    me: () => authed<User>('/me'),

    updateMe: (patch: { name?: string; locale?: Locale }) =>
      authed<User>('/me', { method: 'PATCH', body: JSON.stringify(patch) }),

    admin: {
      listUsers: (query: { q?: string; role?: string; page?: number } = {}) => {
        const params = new URLSearchParams();
        if (query.q) params.set('q', query.q);
        if (query.role) params.set('role', query.role);
        if (query.page) params.set('page', String(query.page));
        const qs = params.toString();
        return authed<AdminUserList>(`/admin/users${qs ? `?${qs}` : ''}`);
      },
      updateUser: (id: string, patch: { isActive?: boolean; role?: 'buyer' | 'admin' }) =>
        authed<User>(`/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
