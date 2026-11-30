'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  GOVERNORATES,
  type Region,
  ApiClientError,
  createApiClient,
  createTranslator,
  isRtl,
  type ApiClient,
  type AuthTokens,
  type ClientApp,
  type Locale,
  type TokenStore,
  type Translator,
  type User,
} from '@be3li/shared';
import { LOCALE_COOKIE } from './server';


interface I18nValue {
  locale: Locale;
  rtl: boolean;
  t: Translator;
  setLocale(locale: Locale): void;
}

const I18nContext = createContext<I18nValue | null>(null);

/** `initialLocale` comes from the cookie on the server, so the first paint is already right. */
export function I18nProvider({ initialLocale, children }: { initialLocale: Locale; children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    document.documentElement.lang = next;
    document.documentElement.dir = isRtl(next) ? 'rtl' : 'ltr';
  }, []);

  const value = useMemo(
    () => ({ locale, rtl: isRtl(locale), t: createTranslator(locale), setLocale }),
    [locale, setLocale],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error('useI18n must be used inside <I18nProvider>');
  return value;
}

type Status = 'loading' | 'signedOut' | 'signedIn';

interface AuthValue {
  status: Status;
  user: User | null;
  api: ApiClient;
  verifyOtp(phone: string, code: string, locale: Locale): Promise<void>;
  signOut(): Promise<void>;
  setUser(user: User): void;
  /** Re-reads the account, e.g. to pick up a seller approval. */
  refreshUser(): Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

function browserTokenStore(key: string): TokenStore {
  return {
    async get() {
      try {
        const raw = window.localStorage.getItem(key);
        return raw ? (JSON.parse(raw) as AuthTokens) : null;
      } catch {
        return null;
      }
    },
    async set(tokens) {
      try {
        if (tokens) window.localStorage.setItem(key, JSON.stringify(tokens));
        else window.localStorage.removeItem(key);
      } catch {
        // Storage blocked: the session simply lasts until the tab closes.
      }
    },
  };
}

export function AuthProvider({
  app,
  baseUrl,
  children,
}: {
  app: Extract<ClientApp, 'web' | 'admin'>;
  baseUrl: string;
  children: ReactNode;
}) {
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUser] = useState<User | null>(null);

  const api = useMemo(
    () =>
      createApiClient({
        baseUrl,
        app,
        tokens: browserTokenStore(`be3li.${app}.tokens`),
        onSignedOut: () => {
          setUser(null);
          setStatus('signedOut');
        },
      }),
    [app, baseUrl],
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!(await api.isSignedIn())) {
        if (!cancelled) setStatus('signedOut');
        return;
      }
      try {
        const me = await api.me();
        if (cancelled) return;
        setUser(me);
        setStatus('signedIn');
      } catch (error) {
        if (cancelled) return;
        if (error instanceof ApiClientError && [401, 403].includes(error.status)) await api.logout();
        setStatus('signedOut');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [api]);

  const verifyOtp = useCallback(
    async (phone: string, code: string, locale: Locale) => {
      const result = await api.verifyOtp(phone, code, locale);
      setUser(result.user);
      setStatus('signedIn');
    },
    [api],
  );

  const signOut = useCallback(async () => {
    await api.logout();
    setUser(null);
    setStatus('signedOut');
  }, [api]);

  const refreshUser = useCallback(async () => {
    try {
      setUser(await api.me());
    } catch {
      // Keep showing what we have; a rejected session is handled by onSignedOut.
    }
  }, [api]);

  const value = useMemo(
    () => ({ status, user, api, verifyOtp, signOut, setUser, refreshUser }),
    [status, user, api, verifyOtp, signOut, refreshUser],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>');
  return value;
}

export function LanguageToggle() {
  const { locale, setLocale } = useI18n();
  const next = locale === 'ar' ? 'en' : 'ar';
  return (
    <button
      type="button"
      className="btn btn-small"
      style={{ background: 'var(--color-bg)', color: 'var(--color-ink)' }}
      lang={next}
      onClick={() => setLocale(next)}
    >
      {next === 'en' ? 'English' : 'العربية'}
    </button>
  );
}

/** The regions of the country this platform works in (Jordan's governorates until the settings arrive). */
export function useRegions(): Region[] {
  const { api } = useAuth();
  const [regions, setRegions] = useState<Region[]>(() => GOVERNORATES.map((g) => ({ ...g })));
  useEffect(() => {
    let alive = true;
    api
      .settings()
      .then((s) => alive && s.regions?.length && setRegions(s.regions))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [api]);
  return regions;
}
