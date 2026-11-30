'use client';

import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { ApiClientError, errorKey, type LicenseStatus, type MessageKey } from '@be3li/shared';
import { useAuth, useI18n } from '@be3li/web-kit';

/** `admin.shop.com` → `shop.com`: the platform's domain is usually the one above the panel's. */
function guessDomain(host: string): string {
  const labels = host.split('.');
  return labels.length > 2 ? labels.slice(1).join('.') : host;
}

/**
 * A sold copy shows this instead of the panel until an admin enters the
 * buyer's activation code. Copies that need no activation pass straight through.
 */
export function LicenseGate({ children }: { children: ReactNode }) {
  const { api, user, signOut } = useAuth();
  const { t } = useI18n();
  const [status, setStatus] = useState<LicenseStatus | null>(null);
  const [code, setCode] = useState('');
  const [domain, setDomain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);

  useEffect(() => {
    let alive = true;
    setDomain(guessDomain(window.location.hostname));
    api
      .license()
      .then((s) => alive && setStatus(s))
      // An API from before activation existed has nothing to activate.
      .catch(() => alive && setStatus({ required: false, active: true, domain: null }));
    return () => {
      alive = false;
    };
  }, [api]);

  if (!status) return <p className="adm-loading muted">{t('common.loading')}</p>;
  if (!status.required || status.active) return <>{children}</>;

  async function activate(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      setStatus(await api.admin.activateLicense(code.trim(), domain.trim()));
    } catch (e) {
      setError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-box">
        {user?.role === 'admin' ? (
          <form className="stack" onSubmit={activate} noValidate>
            <div>
              <h1>{t('license.title')}</h1>
              <p className="muted">{t('license.intro')}</p>
            </div>
            <div className="field">
              <label htmlFor="license-code">{t('license.code')}</label>
              <input id="license-code" className="input ltr" style={{ textAlign: 'start' }} autoComplete="off" spellCheck={false} placeholder="BE3LI-XXXX-XXXX-XXXX-XXXX" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} required />
            </div>
            <div className="field">
              <label htmlFor="license-domain">{t('license.domain')}</label>
              <input id="license-domain" className="input ltr" style={{ textAlign: 'start' }} autoComplete="off" spellCheck={false} value={domain} onChange={(e) => setDomain(e.target.value)} aria-describedby="license-domain-hint" required />
              <span id="license-domain-hint" className="hint">
                {t('license.domainHint')}
              </span>
            </div>
            {error ? (
              <div role="alert" className="notice notice-error">
                {t(error)}
              </div>
            ) : null}
            <button className="btn btn-brand btn-block" disabled={busy || code.trim().length < 8 || !domain.trim()}>
              {busy ? t('common.loading') : t('license.activate')}
            </button>
          </form>
        ) : (
          <div className="notice notice-info">{t('license.adminOnly')}</div>
        )}
        <div style={{ textAlign: 'center' }}>
          <button type="button" className="btn btn-link" onClick={signOut}>
            {t('auth.logout')}
          </button>
        </div>
      </div>
    </main>
  );
}
