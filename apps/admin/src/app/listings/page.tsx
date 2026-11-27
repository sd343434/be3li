'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiClientError, errorKey, formatPrice, marketKey, type AdminListing, type MessageKey } from '@be3li/shared';
import { useAuth, useI18n } from '@be3li/web-kit';
import { AdminShell } from '../AdminShell';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
type Filter = '' | 'active' | 'hidden';

/** Listings moderation, plus the platform currency shown next to every price. */
export default function ListingsPage() {
  const { status, api } = useAuth();
  const { t, locale } = useI18n();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('');
  const [data, setData] = useState<{ items: AdminListing[]; total: number } | null>(null);
  const [currency, setCurrency] = useState<string | null>(null);
  const [currencyDraft, setCurrencyDraft] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<MessageKey | null>(null);
  const [saved, setSaved] = useState(false);

  const toError = (e: unknown): MessageKey => (e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');

  const load = useCallback(async () => {
    try {
      setData(await api.admin.listListings({ q: q.trim() || undefined, status: filter || undefined }));
      setError(null);
    } catch (e) {
      setError(toError(e));
    }
  }, [api, q, filter]);

  useEffect(() => {
    if (status !== 'signedIn') return;
    const timer = setTimeout(load, 250);
    return () => clearTimeout(timer);
  }, [status, load]);

  useEffect(() => {
    void api.settings().then((s) => {
      setCurrency(s.currency);
      setCurrencyDraft(s.currency ?? '');
    }).catch(() => undefined);
  }, [api]);

  async function saveCurrency(event: FormEvent) {
    event.preventDefault();
    setSaved(false);
    try {
      const next = await api.admin.updateSettings({ currency: currencyDraft.trim() || null });
      setCurrency(next.currency);
      setCurrencyDraft(next.currency ?? '');
      setError(null);
      setSaved(true);
    } catch (e) {
      setError(toError(e));
    }
  }

  async function act(listing: AdminListing, action: () => Promise<unknown>) {
    setBusyId(listing.id);
    try {
      await action();
      await load();
    } catch (e) {
      setError(toError(e));
    } finally {
      setBusyId(null);
    }
  }

  function hide(listing: AdminListing) {
    // The reason is sent to the seller, so it is required.
    const reason = window.prompt(t('admin.hideReason'))?.trim();
    if (!reason) return;
    if (reason.length < 5) return setError('error.validation_failed');
    void act(listing, () => api.admin.hideListing(listing.id, reason));
  }

  return (
    <AdminShell>
      <div className="pager">
        <h1>{t('admin.listings')}</h1>
        {data ? <span className="muted ltr">{data.total}</span> : null}
      </div>

      <form className="card stack" onSubmit={saveCurrency}>
        <div className="toolbar">
          <div className="field">
            <label htmlFor="currency">{t('admin.currency')}</label>
            <input id="currency" className="input ltr" style={{ textAlign: 'start', textTransform: 'uppercase' }} maxLength={3} value={currencyDraft} onChange={(e) => setCurrencyDraft(e.target.value)} aria-describedby="currency-hint" />
          </div>
          <button className="btn btn-ink">{t('admin.saveCurrency')}</button>
        </div>
        <span id="currency-hint" className="hint">{currency ? t('admin.currencyHint') : t('admin.currencyUnset')}</span>
        {saved ? <span role="status" className="notice notice-success">{t('account.saved')}</span> : null}
      </form>

      <div className="toolbar">
        <div className="field">
          <label htmlFor="q">{t('common.search')}</label>
          <input id="q" className="input" type="search" placeholder={t('admin.searchListings')} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="field" style={{ flex: '0 0 auto' }}>
          <label htmlFor="status">{t('admin.status')}</label>
          <select id="status" className="input" value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
            <option value="">{t('common.all')}</option>
            <option value="active">{t('admin.listingActive')}</option>
            <option value="hidden">{t('admin.listingHidden')}</option>
          </select>
        </div>
      </div>

      {error ? (
        <div role="alert" className="notice notice-error">
          {t(error)}
        </div>
      ) : null}

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{t('admin.listingTitle')}</th>
              <th>{t('admin.price')}</th>
              <th>{t('listing.seller')}</th>
              <th>{t('seller.city')}</th>
              <th>{t('admin.status')}</th>
              <th>{t('admin.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {data?.items.map((l) => (
              <tr key={l.id}>
                <td>
                  <span className="row">
                    {l.coverImageId ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img className="thumb" src={`${API_URL}/media/${l.coverImageId}`} alt="" />
                    ) : null}
                    <span>
                      {l.title}
                      <br />
                      <span className={`badge ${l.market === 'new' ? 'badge-brand' : 'badge-used'}`}>{t(marketKey(l.market))}</span>
                    </span>
                  </span>
                </td>
                <td>{formatPrice(l.price, currency, locale)}</td>
                <td>
                  {l.seller.businessName} <span className="ltr muted">{l.seller.phone}</span>
                </td>
                <td>{l.city}</td>
                <td>
                  <span className={`badge ${l.status === 'active' ? 'badge-used' : 'badge-danger'}`}>
                    {t(l.status === 'active' ? 'admin.listingActive' : 'admin.listingHidden')}
                  </span>
                  {l.hiddenReason ? <span className="hint" style={{ display: 'block', whiteSpace: 'normal' }}>{l.hiddenReason}</span> : null}
                </td>
                <td>
                  {l.status === 'active' ? (
                    <button type="button" className="btn btn-small btn-outline" disabled={busyId === l.id} onClick={() => hide(l)}>
                      {t('admin.hideListing')}
                    </button>
                  ) : (
                    <button type="button" className="btn btn-small btn-outline" disabled={busyId === l.id} onClick={() => act(l, () => api.admin.restoreListing(l.id))}>
                      {t('admin.restoreListing')}
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {data && data.items.length === 0 ? (
              <tr>
                <td colSpan={6} className="muted">{t('admin.noListings')}</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </AdminShell>
  );
}
