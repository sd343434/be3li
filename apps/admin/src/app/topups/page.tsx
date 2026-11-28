'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiClientError, errorKey, formatPrice, type AdminTopUpRequest, type MessageKey } from '@be3li/shared';
import { useAuth, useI18n } from '@be3li/web-kit';
import { AdminShell } from '../AdminShell';

type Tab = 'pending' | 'approved' | 'rejected';
const TABS: { id: Tab; label: MessageKey }[] = [
  { id: 'pending', label: 'cliq.status.pending' },
  { id: 'approved', label: 'cliq.status.approved' },
  { id: 'rejected', label: 'cliq.status.rejected' },
];

/** Wallet top-ups paid by CliQ transfer: look at the receipt, check the bank account, then confirm or reject. */
export default function TopUpsPage() {
  const { status, api } = useAuth();
  const { t, locale } = useI18n();
  const [tab, setTab] = useState<Tab>('pending');
  const [rows, setRows] = useState<AdminTopUpRequest[] | null>(null);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [receipt, setReceipt] = useState<{ id: string; url: string } | null>(null);
  const [currency, setCurrency] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<MessageKey | null>(null);

  const fail = (e: unknown) => setError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');
  const load = useCallback(async () => {
    try {
      setRows(await api.admin.listTopUpRequests(tab));
    } catch (e) {
      fail(e);
    }
  }, [api, tab]);
  useEffect(() => {
    if (status !== 'signedIn') return;
    void load();
    void api.settings().then((s) => setCurrency(s.currency)).catch(() => undefined);
  }, [status, api, load]);

  async function act(id: string, action: () => Promise<unknown>) {
    setBusy(id);
    setError(null);
    try {
      await action();
      await load();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  }

  // The receipt is private: it is fetched with the admin's session and shown from memory.
  async function showReceipt(r: AdminTopUpRequest) {
    if (receipt) URL.revokeObjectURL(receipt.url);
    if (receipt?.id === r.id) return setReceipt(null);
    try {
      setReceipt({ id: r.id, url: URL.createObjectURL(await api.downloadDocument(r.receiptId)) });
    } catch (e) {
      fail(e);
    }
  }

  const approve = (r: AdminTopUpRequest) => {
    const amount = Number(amounts[r.id] ?? r.amount);
    if (!(amount > 0) || !window.confirm(`${t('admin.confirmTopup')}: ${formatPrice(amount, currency, locale)} → ${r.userPhone}`)) return;
    void act(r.id, () => api.admin.approveTopUp(r.id, amount));
  };
  const reject = (r: AdminTopUpRequest) => {
    const reason = window.prompt(t('admin.rejectReason'))?.trim();
    if (!reason || reason.length < 5) return;
    void act(r.id, () => api.admin.rejectTopUp(r.id, reason));
  };

  const time = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-u-nu-latn' : 'en', { dateStyle: 'medium', timeStyle: 'short' });
  const money = (v: string) => formatPrice(v, currency, locale);

  return (
    <AdminShell>
      <h1>{t('admin.topups')}</h1>
      <p className="muted">{t('admin.topupsNote')}</p>
      <div className="row" role="tablist" style={{ flexWrap: 'wrap' }}>
        {TABS.map((item) => (
          <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} className={`btn btn-small ${tab === item.id ? 'btn-ink' : 'btn-outline'}`} onClick={() => { setTab(item.id); setRows(null); }}>
            {t(item.label)}
          </button>
        ))}
      </div>
      {error ? <div role="alert" className="notice notice-error">{t(error)}</div> : null}

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{t('admin.topupUser')}</th>
              <th>{t('cliq.amount')}</th>
              <th>{t('admin.submitted')}</th>
              <th>{t('admin.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {rows?.map((r) => (
              <tr key={r.id} data-testid="topup-row">
                <td>
                  <strong>{r.userName || '—'}</strong>
                  <span className="ltr" style={{ display: 'block' }}>{r.userPhone}</span>
                </td>
                <td>
                  <strong>{money(r.amount)}</strong>
                  {r.credited && r.credited !== r.amount ? <span className="hint" style={{ display: 'block' }}>{t('admin.creditAmount')}: {money(r.credited)}</span> : null}
                  {r.note ? <span className="hint" style={{ display: 'block' }}>{r.note}</span> : null}
                </td>
                <td>{time.format(new Date(r.createdAt))}</td>
                <td>
                  <span className="row" style={{ flexWrap: 'wrap', alignItems: 'center' }}>
                    <button type="button" className="btn btn-small btn-outline" data-testid="view-receipt" onClick={() => showReceipt(r)}>{t('admin.viewReceipt')}</button>
                    {r.status === 'pending' ? (
                      <>
                        <input className="input ltr" style={{ width: 110 }} inputMode="decimal" aria-label={t('admin.creditAmount')} data-testid="credit-amount" value={amounts[r.id] ?? String(Number(r.amount))} onChange={(e) => setAmounts({ ...amounts, [r.id]: e.target.value.replace(/[^0-9.]/g, '') })} />
                        <button type="button" className="btn btn-small btn-ink" data-testid="approve-topup" disabled={busy === r.id} onClick={() => approve(r)}>{t('admin.confirmTopup')}</button>
                        <button type="button" className="btn btn-small btn-outline" disabled={busy === r.id} onClick={() => reject(r)}>{t('admin.rejectTopup')}</button>
                      </>
                    ) : null}
                  </span>
                  {receipt?.id === r.id ? <img data-testid="receipt-image" src={receipt.url} alt={t('admin.viewReceipt')} style={{ display: 'block', maxWidth: 360, maxHeight: 480, marginTop: 10, borderRadius: 12, border: '1px solid var(--color-border)' }} /> : null}
                </td>
              </tr>
            ))}
            {rows && rows.length === 0 ? <tr><td colSpan={4} className="muted">{t('admin.noTopups')}</td></tr> : null}
          </tbody>
        </table>
      </div>
    </AdminShell>
  );
}
