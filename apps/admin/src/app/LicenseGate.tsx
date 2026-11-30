'use client';

import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { ApiClientError, errorKey, type LicenseStatus, type MessageKey } from '@be3li/shared';
import { useAuth, useI18n } from '@be3li/web-kit';

const NOT_NEEDED: LicenseStatus = { required: false, active: true, domain: null, kind: null, expiresAt: null, stopsAt: null };
/** A rented copy starts reminding its admin this long before the paid days end. */
const REMIND_MS = 5 * 24 * 60 * 60 * 1000;

const LicenseContext = createContext<LicenseStatus>(NOT_NEEDED);
/** This copy's licence, for pages inside the panel. */
export const useLicense = () => useContext(LicenseContext);

/** `admin.shop.com` → `shop.com`: the platform's domain is usually the one above the panel's. */
function guessDomain(host: string): string {
  const labels = host.split('.');
  return labels.length > 2 ? labels.slice(1).join('.') : host;
}

/**
 * A sold or rented copy shows the activation screen instead of the panel until
 * an admin enters the activation code. A rented copy also warns, above the
 * panel, when its rent is about to end and during the days of grace. Copies
 * that need no activation pass straight through.
 */
export function LicenseGate({ children }: { children: ReactNode }) {
  const { api, user, signOut } = useAuth();
  const { t, locale } = useI18n();
  const [status, setStatus] = useState<LicenseStatus | null>(null);
  const [renewing, setRenewing] = useState(false);
  const [code, setCode] = useState('');
  const [domain, setDomain] = useState('');
  const [now, setNow] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);

  useEffect(() => {
    let alive = true;
    setNow(Date.now());
    api
      .license()
      .then((s) => {
        if (!alive) return;
        setStatus(s);
        setDomain(s.domain ?? guessDomain(window.location.hostname));
      })
      // An API from before activation existed has nothing to activate.
      .catch(() => alive && setStatus(NOT_NEEDED));
    return () => {
      alive = false;
    };
  }, [api]);

  if (!status) return <p className="adm-loading muted">{t('common.loading')}</p>;

  const isAdmin = user?.role === 'admin';
  const date = (iso: string) => new Date(iso).toLocaleDateString(locale === 'ar' ? 'ar-JO' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const ends = status.expiresAt ? Date.parse(status.expiresAt) : null;
  const ended = status.stopsAt !== null && now > Date.parse(status.stopsAt);

  if (status.active && !renewing) {
    // The rent reminder: gentle in the last days of the month, pressing during the grace.
    const warning =
      status.required && isAdmin && ends !== null && status.stopsAt && now > ends - REMIND_MS
        ? now > ends
          ? { tone: 'notice-error', text: t('license.rentGrace', { date: date(status.stopsAt) }) }
          : { tone: 'notice-info', text: t('license.rentEndsSoon', { date: date(status.expiresAt!) }) }
        : null;
    return (
      <LicenseContext.Provider value={status}>
        {warning ? (
          <div role="alert" className={`notice ${warning.tone} license-banner`}>
            <span>{warning.text}</span>
            <button type="button" className="btn btn-outline" onClick={() => setRenewing(true)}>
              {t('license.enterCode')}
            </button>
          </div>
        ) : null}
        {children}
      </LicenseContext.Provider>
    );
  }

  async function activate(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      setStatus(await api.admin.activateLicense(code.trim(), domain.trim()));
      setNow(Date.now());
      setCode('');
      setRenewing(false);
    } catch (e) {
      setError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');
    } finally {
      setBusy(false);
    }
  }

  const renewal = renewing || ended;
  return (
    <main className="auth-page">
      <div className="auth-box">
        {isAdmin ? (
          <form className="stack" onSubmit={activate} noValidate>
            <div>
              <h1>{t(renewal ? 'license.renewTitle' : 'license.title')}</h1>
              <p className="muted">{t(renewal ? 'license.renewIntro' : 'license.intro')}</p>
            </div>
            {ended ? <div className="notice notice-error">{t('license.rentEnded')}</div> : null}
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
          <div className="notice notice-info">{t(ended ? 'license.rentEnded' : 'license.adminOnly')}</div>
        )}
        <div style={{ textAlign: 'center' }}>
          {renewing ? (
            <button type="button" className="btn btn-link" onClick={() => setRenewing(false)}>
              {t('license.back')}
            </button>
          ) : (
            <button type="button" className="btn btn-link" onClick={signOut}>
              {t('auth.logout')}
            </button>
          )}
        </div>
      </div>
    </main>
  );
}
