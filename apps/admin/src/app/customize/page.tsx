'use client';

import { useState, type FormEvent } from 'react';
import { ApiClientError, errorKey, type MessageKey } from '@be3li/shared';
import { useAuth, useI18n } from '@be3li/web-kit';
import { AdminShell } from '../AdminShell';

/** The owner of a sold or rented copy asks the seller for an addition: what they want, and a WhatsApp number to reach them on. */
export default function CustomizePage() {
  return (
    <AdminShell>
      <CustomizeForm />
    </AdminShell>
  );
}

function CustomizeForm() {
  const { api } = useAuth();
  const { t } = useI18n();
  const [details, setDetails] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setSent(false);
    try {
      await api.admin.requestCustomization(details, whatsapp);
      setSent(true);
      setDetails('');
    } catch (e) {
      setError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="stack" style={{ maxWidth: 640 }} onSubmit={send} noValidate>
      <div>
        <h1>{t('custom.title')}</h1>
        <p className="muted">{t('custom.intro')}</p>
      </div>
      <div className="field">
        <label htmlFor="custom-details">{t('custom.details')}</label>
        <textarea id="custom-details" className="input" style={{ minHeight: 180, paddingBlock: 12 }} maxLength={4000} value={details} onChange={(e) => setDetails(e.target.value)} required />
      </div>
      <div className="field">
        <label htmlFor="custom-whatsapp">{t('custom.whatsapp')}</label>
        <input id="custom-whatsapp" className="input ltr" style={{ textAlign: 'start' }} type="tel" inputMode="tel" autoComplete="tel" placeholder="+" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} aria-describedby="custom-whatsapp-hint" required />
        <span id="custom-whatsapp-hint" className="hint">
          {t('custom.whatsappHint')}
        </span>
      </div>
      {error ? (
        <div role="alert" className="notice notice-error">
          {t(error)}
        </div>
      ) : null}
      {sent ? (
        <div role="status" className="notice notice-success">
          {t('custom.sent')}
        </div>
      ) : null}
      <div>
        <button className="btn btn-brand" disabled={busy || details.trim().length < 10 || whatsapp.replace(/\D/g, '').length < 8}>
          {busy ? t('common.loading') : t('custom.send')}
        </button>
      </div>
    </form>
  );
}
