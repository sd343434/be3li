'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiClientError, errorKey, formatPrice, orderStatusKey, type MessageKey, type Order, type OrderStatus } from '@be3li/shared';
import { useAuth, useI18n } from '@be3li/web-kit';
import { AdminShell } from '../AdminShell';

type Filter = '' | OrderStatus | 'issues';
const FILTERS: Filter[] = ['', 'issues', 'deposit_paid', 'seller_confirmed', 'picked_up', 'out_for_delivery', 'delivered', 'completed', 'cancelled', 'returned'];
const BADGE: Partial<Record<OrderStatus, string>> = { completed: 'badge-used', cancelled: 'badge-danger', returned: 'badge-danger', pending_deposit: 'badge-muted' };
/** The next delivery step the admin team can record, until the courier app does it. */
const NEXT: Partial<Record<OrderStatus, { to: 'picked_up' | 'out_for_delivery' | 'delivered'; label: MessageKey }>> = {
  seller_confirmed: { to: 'picked_up', label: 'admin.advancePickedUp' },
  picked_up: { to: 'out_for_delivery', label: 'admin.advanceOut' },
  out_for_delivery: { to: 'delivered', label: 'admin.advanceDelivered' },
};
const OPEN: OrderStatus[] = ['pending_deposit', 'deposit_paid', 'seller_confirmed', 'picked_up', 'out_for_delivery'];

export default function OrdersPage() {
  const { status, api } = useAuth();
  const { t, locale } = useI18n();
  const [filter, setFilter] = useState<Filter>('');
  const [data, setData] = useState<{ items: Order[]; total: number } | null>(null);
  const [currency, setCurrency] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<MessageKey | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api.admin.listOrders({ status: filter || undefined }));
      setError(null);
    } catch (e) {
      setError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');
    }
  }, [api, filter]);

  useEffect(() => {
    if (status === 'signedIn') void load();
  }, [status, load]);

  useEffect(() => {
    void api.settings().then((s) => setCurrency(s.currency)).catch(() => undefined);
  }, [api]);

  async function act(order: Order, action: () => Promise<unknown>) {
    setBusyId(order.id);
    try {
      await action();
    } catch (e) {
      setError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');
    } finally {
      setBusyId(null);
      await load();
    }
  }

  function resolve(order: Order, outcome: 'completed' | 'returned' | 'cancelled') {
    // The decision moves money, so it always carries a written reason.
    const reason = window.prompt(t('admin.resolveReason'))?.trim();
    if (!reason) return;
    if (reason.length < 5) return setError('error.validation_failed');
    void act(order, () => api.admin.resolveOrder(order.id, { outcome, reason }));
  }

  const money = (value: string) => formatPrice(value, currency, locale);
  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-u-nu-latn' : 'en', { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <AdminShell>
      <div className="pager">
        <h1>{t('admin.orders')}</h1>
        {data ? <span className="muted ltr">{data.total}</span> : null}
      </div>

      <div className="tabs">
        {FILTERS.map((f) => (
          <button key={f || 'all'} type="button" className="btn btn-small btn-outline" aria-pressed={filter === f} onClick={() => { setData(null); setFilter(f); }}>
            {f === '' ? t('common.all') : f === 'issues' ? t('admin.ordersIssues') : t(orderStatusKey(f))}
          </button>
        ))}
      </div>

      {error ? <div role="alert" className="notice notice-error">{t(error)}</div> : null}

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>{t('admin.listingTitle')}</th>
              <th>{t('orders.buyer')}</th>
              <th>{t('listing.seller')}</th>
              <th>{t('checkout.total')}</th>
              <th>{t('admin.status')}</th>
              <th>{t('admin.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {data?.items.map((o) => {
              const next = o.delivery ? NEXT[o.status] : undefined;
              const busy = busyId === o.id;
              return (
                <tr key={o.id}>
                  <td className="ltr">{o.number}</td>
                  <td>
                    {o.items.map((item) => (
                      <span key={item.listingId} style={{ display: 'block' }}>{item.title} × {item.quantity}</span>
                    ))}
                    <span className="hint" style={{ display: 'block' }}>{date.format(new Date(o.createdAt))}</span>
                  </td>
                  <td>
                    {o.buyer.name ?? '—'} <span className="ltr muted">{o.buyer.phone}</span>
                    <span className="hint" style={{ display: 'block', whiteSpace: 'normal' }}>{o.address.city} · {o.address.details}</span>
                  </td>
                  <td>{o.seller.businessName}</td>
                  <td>
                    {money(o.itemsTotal)}
                    <span className="hint" style={{ display: 'block' }}>
                      {t('orders.deposit', { percent: o.depositPercent })}: {money(o.depositAmount)} · {t('orders.commission')}: {money(o.commissionAmount ?? '0')}
                    </span>
                    {o.delivery ? <span className="hint" style={{ display: 'block' }}>{t('checkout.deliveryFee', { km: o.distanceKm ?? 0 })}: {money(o.deliveryFee)}</span> : null}
                  </td>
                  <td>
                    <span className={`badge ${BADGE[o.status] ?? 'badge-delivery'}`}>{t(orderStatusKey(o.status))}</span>
                    {o.fundsStatus !== 'none' ? (
                      <span className="hint" style={{ display: 'block' }}>
                        {t(o.fundsStatus === 'held' ? 'orders.fundsHeld' : o.fundsStatus === 'released' ? 'orders.fundsReleased' : 'orders.fundsRefunded')}
                      </span>
                    ) : null}
                    {o.issueReason ? <span className="notice notice-error" style={{ display: 'block', whiteSpace: 'normal', marginTop: 6 }}>{t('admin.issue', { reason: o.issueReason })}</span> : null}
                  </td>
                  <td>
                    <span className="row" style={{ flexWrap: 'wrap' }}>
                      {next ? (
                        <button type="button" className="btn btn-small btn-ink" disabled={busy} onClick={() => act(o, () => api.admin.advanceOrder(o.id, next.to))}>
                          {t(next.label)}
                        </button>
                      ) : null}
                      {o.status === 'delivered' ? (
                        <>
                          <button type="button" className="btn btn-small btn-outline" disabled={busy} onClick={() => resolve(o, 'completed')}>{t('admin.resolveComplete')}</button>
                          <button type="button" className="btn btn-small btn-outline" disabled={busy} onClick={() => resolve(o, 'returned')}>{t('admin.resolveReturn')}</button>
                        </>
                      ) : null}
                      {OPEN.includes(o.status) ? (
                        <button type="button" className="btn btn-small btn-outline" disabled={busy} onClick={() => resolve(o, 'cancelled')}>{t('admin.resolveCancel')}</button>
                      ) : null}
                    </span>
                  </td>
                </tr>
              );
            })}
            {data && data.items.length === 0 ? (
              <tr><td colSpan={7} className="muted">{t('admin.noOrders')}</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </AdminShell>
  );
}
