import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ApiClientError,
  createApiClient,
  type ApiClient,
  type AuthTokens,
  type ClientApp,
  type Locale,
  type TokenStore,
  type User,
} from '@be3li/shared';
import { useI18n } from './i18n';
import { registerForPush, unregisterFromPush } from './push';
import { storage } from './storage';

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

function tokenStore(key: string): TokenStore {
  return {
    async get() {
      const raw = await storage.get(key);
      if (!raw) return null;
      try {
        return JSON.parse(raw) as AuthTokens;
      } catch {
        return null;
      }
    },
    set: (tokens) => storage.set(key, tokens ? JSON.stringify(tokens) : null),
  };
}

export function AuthProvider({
  app,
  baseUrl,
  children,
}: {
  app: Extract<ClientApp, 'mobile' | 'courier'>;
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
        tokens: tokenStore(`be3li.${app}.tokens`),
        onSignedOut: () => {
          setUser(null);
          setStatus('signedOut');
        },
      }),
    [app, baseUrl],
  );

  // Restore the session on launch.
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
        // Offline at launch: stay signed out for now, but keep the saved session.
        const rejected = error instanceof ApiClientError && [401, 403].includes(error.status);
        if (rejected) await api.logout();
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

  // Once signed in, this phone receives the account's push notifications (and again when the language changes).
  const { locale } = useI18n();
  useEffect(() => {
    if (status === 'signedIn') void registerForPush(api, locale);
  }, [status, api, locale]);

  const signOut = useCallback(async () => {
    await unregisterFromPush(api);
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
