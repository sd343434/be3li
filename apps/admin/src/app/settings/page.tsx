'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { ApiClientError, errorKey, formatPrice, type AdminSettings, type MessageKey } from '@be3li/shared';
import { useAuth, useI18n } from '@be3li/web-kit';
import { AdminShell } from '../AdminShell';

type Draft = Record<keyof AdminSettings, string>;
const NUMBERS: { key: Exclude<keyof AdminSettings, 'currency'>; label: MessageKey; step: string }[] = [
  { key: 'depositPercent', label: 'admin.depositPercent', step: '0.5' },
  { key: 'commissionPercent', label: 'admin.commissionPercent', step: '0.5' },
  { key: 'deliveryBaseFee', label: 'admin.deliveryBaseFee', step: '0.05' },
  { key: 'deliveryFeePerKm', label: 'admin.deliveryFeePerKm', step: '0.05' },
];

/** العملة، العربون، العمولة، ورسوم التوصيل — بدون تحديث للكود. */
export default function SettingsPage() {
  const { status, api } = useAuth();
  const { t, locale } = useI18n();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);

  const toDraft = (s: AdminSettings): Draft => ({
    currency: s.currency,
    depositPercent: String(s.depositPercent),
    commissionPercent: String(s.commissionPercent),
    deliveryBaseFee: String(s.deliveryBaseFee),
    deliveryFeePerKm: String(s.deliveryFeePerKm),
  });

  useEffect(() => {
    if (status === 'signedIn') void api.admin.getSettings().then((s) => setDraft(toDraft(s))).catch(() => setError('error.internal_error'));
  }, [status, api]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft) return;
    setBusy(true);
    setSaved(false);
    setError(null);
    try {
      const next = await api.admin.updateSettings({
        currency: draft.currency.trim(),
        depositPercent: Number(draft.depositPercent),
        commissionPercent: Number(draft.commissionPercent),
        deliveryBaseFee: Number(draft.deliveryBaseFee),
        deliveryFeePerKm: Number(draft.deliveryFeePerKm),
      });
      setDraft(toDraft(next));
      setSaved(true);
    } catch (e) {
      setError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');
    } finally {
      setBusy(false);
    }
  }

  const example = draft ? Number(draft.deliveryBaseFee) + Number(draft.deliveryFeePerKm) * 10 : 0;

  return (
    <AdminShell>
      <h1>{t('admin.settings')}</h1>
      <p className="notice notice-info">{t('admin.settingsIntro')}</p>
      {!draft ? (
        <p className="muted">{t('common.loading')}</p>
      ) : (
        <form className="stack" onSubmit={save} style={{ maxWidth: 640 }}>
          <div className="field">
            <label htmlFor="currency">{t('admin.currency')}</label>
            <input id="currency" className="input ltr" style={{ textAlign: 'start', textTransform: 'uppercase' }} maxLength={3} value={draft.currency} onChange={(e) => setDraft({ ...draft, currency: e.target.value })} required />
            <span className="hint">{t('admin.currencyHint')}</span>
          </div>
          {NUMBERS.map((field) => (
            <div className="field" key={field.key}>
              <label htmlFor={field.key}>{t(field.label)}</label>
              <input id={field.key} className="input ltr" style={{ textAlign: 'start' }} type="number" min={0} step={field.step} value={draft[field.key]} onChange={(e) => setDraft({ ...draft, [field.key]: e.target.value })} required />
            </div>
          ))}
          <span className="hint" data-testid="delivery-example">
            {t('admin.deliveryExample', { fee: formatPrice(Number.isFinite(example) ? example : 0, draft.currency.trim().toUpperCase() || null, locale) })}
          </span>
          {error ? <div role="alert" className="notice notice-error">{t(error)}</div> : null}
          {saved ? <div role="status" className="notice notice-success">{t('account.saved')}</div> : null}
          <button className="btn btn-ink" style={{ alignSelf: 'flex-start' }} disabled={busy}>{busy ? t('common.loading') : t('admin.saveSettings')}</button>
        </form>
      )}
    </AdminShell>
  );
}
