'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiClientError, errorKey, formatPrice, type AdminSubscriber, type MessageKey, type SubscriptionPlan } from '@be3li/shared';
import { useAuth, useI18n } from '@be3li/web-kit';
import { AdminShell } from '../AdminShell';

interface Draft {
  id: string | null;
  nameAr: string;
  nameEn: string;
  price: string;
  maxListings: string;
  sortOrder: string;
  isActive: boolean;
}
const toDraft = (p: SubscriptionPlan): Draft => ({ id: p.id, nameAr: p.nameAr, nameEn: p.nameEn, price: String(Number(p.price)), maxListings: p.maxListings === null ? '' : String(p.maxListings), sortOrder: String(p.sortOrder), isActive: p.isActive });
const NEW: Draft = { id: null, nameAr: '', nameEn: '', price: '', maxListings: '', sortOrder: '0', isActive: true };
const TONE = { active: 'badge-used', grace: 'badge-brand', expired: 'badge-danger' } as const;

/** Real-estate subscriptions: the monthly plans on offer, and who is subscribed. */
export default function SubscriptionsPage() {
  const { status, api } = useAuth();
  const { t, locale } = useI18n();
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [subscribers, setSubscribers] = useState<AdminSubscriber[] | null>(null);
  const [currency, setCurrency] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<MessageKey | null>(null);
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    try {
      setDrafts((await api.admin.listPlans()).map(toDraft));
      setSubscribers(await api.admin.listSubscribers());
    } catch (e) {
      setError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');
    }
  }, [api]);

  useEffect(() => {
    if (status !== 'signedIn') return;
    void load();
    void api.settings().then((s) => setCurrency(s.currency)).catch(() => undefined);
  }, [status, api, load]);

  const change = (index: number, patch: Partial<Draft>) => setDrafts((list) => list?.map((d, i) => (i === index ? { ...d, ...patch } : d)) ?? null);

  async function save(draft: Draft) {
    setBusy(draft.id ?? 'new');
    setError(null);
    setSaved(false);
    try {
      const input = { nameAr: draft.nameAr, nameEn: draft.nameEn, price: Number(draft.price), maxListings: draft.maxListings === '' ? null : Number(draft.maxListings), sortOrder: Number(draft.sortOrder) || 0, isActive: draft.isActive };
      if (draft.id) await api.admin.updatePlan(draft.id, input);
      else await api.admin.createPlan(input);
      setSaved(true);
      await load();
    } catch (e) {
      setError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');
    } finally {
      setBusy(null);
    }
  }

  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-u-nu-latn' : 'en', { dateStyle: 'medium' });

  return (
    <AdminShell>
      <h1>{t('admin.subscriptions')}</h1>
      {error ? <p className="notice notice-error" role="alert">{t(error)}</p> : null}
      {saved ? <p className="notice notice-success">{t('admin.planSaved')}</p> : null}

      <h2>{t('admin.plans')}</h2>
      <p className="muted">{t('admin.planNote')}</p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{t('admin.nameAr')}</th>
              <th>{t('admin.nameEn')}</th>
              <th>{t('admin.planPrice')}{currency ? ` (${currency})` : ''}</th>
              <th>{t('admin.planLimit')}</th>
              <th>{t('admin.sortOrder')}</th>
              <th>{t('admin.isActive')}</th>
              <th>{t('admin.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {drafts?.map((d, index) => (
              <tr key={d.id ?? 'new'} data-testid="plan-row">
                <td><input className="input" aria-label={t('admin.nameAr')} value={d.nameAr} onChange={(e) => change(index, { nameAr: e.target.value })} /></td>
                <td><input className="input ltr" aria-label={t('admin.nameEn')} value={d.nameEn} onChange={(e) => change(index, { nameEn: e.target.value })} /></td>
                <td><input className="input ltr" style={{ width: 110 }} aria-label={t('admin.planPrice')} inputMode="decimal" value={d.price} onChange={(e) => change(index, { price: e.target.value.replace(/[^0-9.]/g, '') })} /></td>
                <td><input className="input ltr" style={{ width: 110 }} aria-label={t('admin.planLimit')} inputMode="numeric" placeholder="∞" value={d.maxListings} onChange={(e) => change(index, { maxListings: e.target.value.replace(/[^0-9]/g, '') })} /></td>
                <td><input className="input ltr" style={{ width: 80 }} aria-label={t('admin.sortOrder')} inputMode="numeric" value={d.sortOrder} onChange={(e) => change(index, { sortOrder: e.target.value.replace(/[^0-9]/g, '') })} /></td>
                <td><input type="checkbox" aria-label={t('admin.isActive')} checked={d.isActive} onChange={(e) => change(index, { isActive: e.target.checked })} /></td>
                <td>
                  <button type="button" className="btn btn-small btn-ink" disabled={busy !== null || !d.nameAr.trim() || !d.nameEn.trim() || !(Number(d.price) > 0)} onClick={() => save(d)}>
                    {busy === (d.id ?? 'new') ? t('common.loading') : t('admin.savePlan')}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {drafts && !drafts.some((d) => d.id === null) ? (
        <button type="button" className="btn btn-outline" style={{ alignSelf: 'flex-start' }} onClick={() => setDrafts([...drafts, { ...NEW, sortOrder: String(drafts.length + 1) }])}>
          {t('admin.addPlan')}
        </button>
      ) : null}

      <h2>{t('admin.subscribers')}</h2>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{t('admin.seller')}</th>
              <th>{t('account.phone')}</th>
              <th>{t('admin.plan')}</th>
              <th>{t('admin.status')}</th>
              <th>{t('admin.periodEnd')}</th>
            </tr>
          </thead>
          <tbody>
            {subscribers?.map((s) => (
              <tr key={s.userId} data-testid="subscriber-row">
                <td>{s.businessName}</td>
                <td><span className="ltr">{s.phone}</span></td>
                <td>{locale === 'ar' ? s.planNameAr : s.planNameEn}</td>
                <td>
                  <span className={`badge ${TONE[s.status]}`}>{t(`sub.status.${s.status}`)}</span>
                  {s.autoRenew ? <span className="hint" style={{ display: 'block' }}>{t('admin.autoRenewOn')}</span> : null}
                </td>
                <td>{date.format(new Date(s.periodEnd))}</td>
              </tr>
            ))}
            {subscribers && subscribers.length === 0 ? (
              <tr><td colSpan={5} className="muted">{t('admin.noSubscribers')}</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </AdminShell>
  );
}
