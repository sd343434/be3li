import { describe, expect, it, vi } from 'vitest';
import { ApiClientError, createApiClient, type TokenStore } from './client';
import { API_ERROR_CODES, type AuthTokens } from './types';
import { errorKey, messages, translate } from './i18n';
import { canBuy, canPublish } from './permissions';

describe('i18n', () => {
  it('has every key in both languages, with the same placeholders', () => {
    const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
    expect(Object.keys(messages.en).sort()).toEqual(Object.keys(messages.ar).sort());
    for (const key of Object.keys(messages.ar) as (keyof typeof messages.ar)[]) {
      expect(messages.en[key].trim(), key).not.toBe('');
      expect(placeholders(messages.en[key]), key).toBe(placeholders(messages.ar[key]));
    }
  });

  it('has a message for every API error code', () => {
    for (const code of API_ERROR_CODES) expect(messages.ar[errorKey(code)]).toBeTruthy();
  });

  it('fills placeholders', () => {
    expect(translate('en', 'auth.resendIn', { seconds: 30 })).toContain('30');
  });
});

describe('permissions', () => {
  it('sellers can buy; only approved sellers can publish', () => {
    expect(canBuy({ role: 'seller' })).toBe(true);
    expect(canBuy({ role: 'courier' })).toBe(false);
    expect(canPublish({ role: 'seller', sellerStatus: 'approved' })).toBe(true);
    expect(canPublish({ role: 'seller', sellerStatus: 'pending' })).toBe(false);
    expect(canPublish({ role: 'buyer', sellerStatus: 'approved' })).toBe(false);
  });
});

function memoryStore(initial: AuthTokens | null): TokenStore & { value: AuthTokens | null } {
  const store = {
    value: initial,
    get: async () => store.value,
    set: async (t: AuthTokens | null) => {
      store.value = t;
    },
  };
  return store;
}
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const tokens = (n: number): AuthTokens => ({ accessToken: `a${n}`, refreshToken: `r${n}`, expiresIn: 900 });

describe('api client', () => {
  it('refreshes once when several requests hit an expired token, then retries them', async () => {
    const store = memoryStore(tokens(1));
    let refreshCalls = 0;
    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const path = String(url).replace('http://api', '');
      if (path === '/auth/refresh') {
        refreshCalls++;
        return json(200, tokens(2));
      }
      const auth = (init?.headers as Record<string, string>).Authorization;
      return auth === 'Bearer a2' ? json(200, { id: 'u1' }) : json(401, { code: 'unauthorized' });
    });
    const api = createApiClient({ baseUrl: 'http://api', app: 'web', tokens: store, fetch: fetchMock as typeof fetch });

    const [a, b] = await Promise.all([api.me(), api.me()]);
    expect(a.id).toBe('u1');
    expect(b.id).toBe('u1');
    expect(refreshCalls).toBe(1);
    expect(store.value).toEqual(tokens(2));
  });

  it('signs out when the refresh token is rejected', async () => {
    const store = memoryStore(tokens(1));
    const onSignedOut = vi.fn();
    const fetchMock = vi.fn(async () => json(401, { code: 'session_expired' }));
    const api = createApiClient({ baseUrl: 'http://api', app: 'web', tokens: store, fetch: fetchMock as typeof fetch, onSignedOut });

    await expect(api.me()).rejects.toMatchObject({ code: 'session_expired' });
    expect(store.value).toBeNull();
    expect(onSignedOut).toHaveBeenCalledOnce();
  });

  it('keeps the session when the refresh call fails for a server reason', async () => {
    const store = memoryStore(tokens(1));
    const fetchMock = vi.fn(async (url: string | URL | Request) =>
      String(url).endsWith('/auth/refresh') ? json(503, {}) : json(401, { code: 'unauthorized' }),
    );
    const api = createApiClient({ baseUrl: 'http://api', app: 'web', tokens: store, fetch: fetchMock as typeof fetch });
    await expect(api.me()).rejects.toBeInstanceOf(ApiClientError);
    expect(store.value).toEqual(tokens(1));
  });

  it('stores tokens after verifying a code and surfaces API error codes', async () => {
    const store = memoryStore(null);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json(400, { code: 'otp_invalid', message: 'x' }))
      .mockResolvedValueOnce(json(200, { ...tokens(1), user: { id: 'u1' } }));
    const api = createApiClient({ baseUrl: 'http://api/', app: 'mobile', tokens: store, fetch: fetchMock as typeof fetch });

    await expect(api.verifyOtp('+1', '000000')).rejects.toMatchObject({ code: 'otp_invalid', status: 400 });
    expect(store.value).toBeNull();
    await api.verifyOtp('+1', '123456');
    expect(store.value).toEqual(tokens(1));
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({ app: 'mobile' });
  });
});
