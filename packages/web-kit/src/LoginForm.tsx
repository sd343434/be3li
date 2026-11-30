'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { ApiClientError, errorKey, type DemoAccess, type DemoAccount, type MessageKey } from '@be3li/shared';
import { useAuth, useI18n } from './providers';

/** Phone number → 6-digit code. `subtitle` lets the admin panel show its own note. */
export function LoginForm({ subtitle }: { subtitle?: MessageKey }) {
  const { t, locale } = useI18n();
  const { api, verifyOtp } = useAuth();

  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [phone, setPhone] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState<string | null>(null);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);

  const [demo, setDemo] = useState<DemoAccess | null>(null);

  const waitSeconds = Math.max(0, Math.ceil((resendAt - now) / 1000));

  // A public demo lists its accounts here; everywhere else the list is empty.
  useEffect(() => {
    let alive = true;
    api
      .demoAccess()
      .then((access) => alive && setDemo(access))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [api]);

  useEffect(() => {
    if (step !== 'code' || waitSeconds === 0) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [step, waitSeconds]);

  function fail(e: unknown) {
    if (e instanceof ApiClientError) {
      setError(errorKey(e.code));
      if (e.retryAfterSeconds) {
        setNow(Date.now());
        setResendAt(Date.now() + e.retryAfterSeconds * 1000);
      }
    } else {
      setError('error.internal_error');
    }
  }

  async function sendCode(event?: FormEvent) {
    event?.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await api.requestOtp(phone);
      setSentTo(result.phone);
      setDevCode(result.devCode ?? null);
      setCode('');
      setNow(Date.now());
      setResendAt(Date.now() + result.resendInSeconds * 1000);
      setStep('code');
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  async function enterDemo(account: DemoAccount) {
    if (busy || !demo?.code) return;
    setBusy(true);
    setError(null);
    try {
      await verifyOtp(account.phone, demo.code, locale);
    } catch (e) {
      fail(e);
      setBusy(false);
    }
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await verifyOtp(sentTo, code, locale);
    } catch (e) {
      fail(e);
      setBusy(false);
    }
  }

  if (step === 'phone') {
    return (
      <form className="stack" onSubmit={sendCode} noValidate>
        <div>
          <h1>{t('auth.title')}</h1>
          <p className="muted">{t(subtitle ?? 'auth.subtitle')}</p>
        </div>
        <div className="field">
          <label htmlFor="phone">{t('auth.phone')}</label>
          <input
            id="phone"
            className="input ltr"
            style={{ textAlign: 'start' }}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="+"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            aria-describedby="phone-hint"
            required
          />
          <span id="phone-hint" className="hint">
            {t('auth.phoneHint')}
          </span>
        </div>
        {error ? (
          <div role="alert" className="notice notice-error">
            {t(error)}
          </div>
        ) : null}
        <button className="btn btn-brand btn-block" disabled={busy || phone.trim().length < 6}>
          {busy ? t('common.loading') : t('auth.sendCode')}
        </button>
        {demo?.code && demo.accounts.length > 0 ? (
          <section className="demo-accounts" aria-labelledby="demo-accounts-title">
            <strong id="demo-accounts-title">{t('auth.demoTitle')}</strong>
            <span className="hint">{t('auth.demoHint', { code: `⁦${demo.code}⁩` })}</span>
            {demo.accounts.map((account) => (
              <button key={account.phone} type="button" className="btn btn-outline btn-block" disabled={busy} onClick={() => enterDemo(account)}>
                <span>{t(`auth.demo.${account.kind}`)}</span>
                <span className="hint ltr">{account.phone}</span>
              </button>
            ))}
          </section>
        ) : null}
      </form>
    );
  }

  return (
    <form className="stack" onSubmit={verify} noValidate>
      <div>
        <h1>{t('auth.codeTitle')}</h1>
        <p className="muted">{t('auth.codeSubtitle', { phone: `⁦${sentTo}⁩` })}</p>
      </div>
      {devCode ? <div className="notice notice-info">{t('auth.devCode', { code: devCode })}</div> : null}
      {demo?.code ? <div className="notice notice-info">{t('auth.demoCode', { code: `⁦${demo.code}⁩` })}</div> : null}
      <div className="field">
        <label htmlFor="code">{t('auth.code')}</label>
        <input
          id="code"
          className="input input-code ltr"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          autoFocus
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/[^0-9٠-٩۰-۹]/g, '').slice(0, 6))}
          required
        />
      </div>
      {error ? (
        <div role="alert" className="notice notice-error">
          {t(error)}
        </div>
      ) : null}
      <button className="btn btn-brand btn-block" disabled={busy || code.length !== 6}>
        {busy ? t('common.loading') : t('auth.verify')}
      </button>
      <div style={{ textAlign: 'center' }}>
        {waitSeconds > 0 ? (
          <p className="hint">{t('auth.resendIn', { seconds: waitSeconds })}</p>
        ) : (
          <button type="button" className="btn btn-link" onClick={() => sendCode()}>
            {t('auth.resend')}
          </button>
        )}
        <button
          type="button"
          className="btn btn-link"
          onClick={() => {
            setStep('phone');
            setError(null);
          }}
        >
          {t('auth.changePhone')}
        </button>
      </div>
    </form>
  );
}
