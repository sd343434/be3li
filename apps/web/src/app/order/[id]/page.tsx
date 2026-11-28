'use client';

import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { orderStatusKey, type MessageKey, type Order, type OrderDelivery, type OrderStatus, type PaymentMethod } from '@be3li/shared';
import { useAuth, useI18n } from '@be3li/web-kit';
import { SiteFooter, SiteHeader } from '../../SiteHeader';
import { PayMethod, toError, useRequireLogin, useShop } from '../../shop';

const DELIVERY_STEPS: OrderStatus[] = ['deposit_paid', 'seller_confirmed', 'picked_up', 'out_for_delivery', 'delivered', 'completed'];
const PICKUP_STEPS: OrderStatus[] = ['deposit_paid', 'seller_confirmed', 'delivered', 'completed'];

/** طلب واحد للمشتري: الحالة، التتبع، المبالغ، الدفع، وتأكيد الاستلام. */
export default function OrderPage() {
  const { id } = useParams<{ id: string }>();
  const { t, locale } = useI18n();
  const { api, refreshUser } = useAuth();
  const { price } = useShop();
  const ready = useRequireLogin();
  const [order, setOrder] = useState<Order | null | undefined>(undefined);
  const [delivery, setDelivery] = useState<OrderDelivery | null>(null);
  const [method, setMethod] = useState<PaymentMethod>('card');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const [asking, setAsking] = useState<'cancel' | 'issue' | null>(null);
  const [reason, setReason] = useState('');

  const load = useCallback(async () => {
    try {
      setOrder(await api.orders.get(id));
      setDelivery(await api.orders.delivery(id).catch(() => null));
    } catch {
      setOrder(null);
    }
  }, [api, id]);
  useEffect(() => {
    if (ready) void load();
  }, [ready, load]);

  async function act(action: () => Promise<Order>) {
    setBusy(true);
    setError(null);
    try {
      setOrder(await action());
      setAsking(null);
      setReason('');
      await refreshUser();
      setDelivery(await api.orders.delivery(id).catch(() => null));
    } catch (e) {
      setError(toError(e));
      await load();
    } finally {
      setBusy(false);
    }
  }

  const body = () => {
    if (order === undefined) return <p className="muted">{t('common.loading')}</p>;
    if (order === null) return <div className="empty"><strong>{t('error.not_found')}</strong></div>;
    const closed = order.status === 'cancelled' || order.status === 'returned';
    const steps = order.delivery ? DELIVERY_STEPS : PICKUP_STEPS;
    const reached = steps.indexOf(order.status);
    const time = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-u-nu-latn' : 'en', { dateStyle: 'medium', timeStyle: 'short' });
    const canPayRemaining = !order.remainingPaidVia && ['deposit_paid', 'seller_confirmed', 'picked_up', 'out_for_delivery'].includes(order.status);
    const canCancel = ['pending_deposit', 'deposit_paid'].includes(order.status);
    return (
      <>
        <h1>{t('orders.number', { number: order.number })}</h1>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <span className="badge badge-muted" data-testid="order-status">{order.status === 'picked_up' && order.warehouse?.at ? t('order.atWarehouse') : t(orderStatusKey(order.status))}</span>
          <span className="muted">{order.seller.businessName}</span>
        </div>
        {order.items.map((item) => (
          <div key={item.listingId} className="line">
            {item.coverImageId ? <img src={api.mediaUrl(item.coverImageId)} alt="" /> : <span className="line-blank" />}
            <span className="grow"><strong>{item.title} × {item.quantity}</strong><span className="hint" style={{ display: 'block' }}>{price(item.lineTotal)}</span></span>
          </div>
        ))}

        {closed ? (
          <p className="notice notice-error">
            {order.cancelledBy === 'system' ? t('orders.expired') : `${t(orderStatusKey(order.status))}${order.cancelReason ? ` — ${order.cancelReason}` : ''}`}
            {order.fundsStatus === 'refunded' ? ` ${t('orders.refunded')}` : ''}
          </p>
        ) : order.status === 'pending_deposit' ? (
          <p className="notice notice-info">{t('orders.depositDue', { minutes: Math.max(1, Math.ceil((new Date(order.depositDueAt).getTime() - Date.now()) / 60000)) })}</p>
        ) : (
          <div className="card stack" data-testid="timeline" style={{ gap: 'var(--space-sm)' }}>
            <strong>{t('orders.tracking')}</strong>
            <ol className="steps">
              {steps.flatMap((step, index) => {
                const row = (key: string, label: string, done: boolean, when?: string | null) => (
                  <li key={key} data-testid={`step-${key}`} className={done ? 'is-done' : ''}>
                    <span>{label}</span>
                    {when ? <span className="hint">{time.format(new Date(when))}</span> : null}
                  </li>
                );
                const rows = [row(step, t(orderStatusKey(step)), index <= reached, order.events.find((e) => e.status === step)?.createdAt)];
                // A delivery company's warehouse sits between the seller and the way to the buyer.
                if (step === 'picked_up' && order.warehouse) rows.push(row('warehouse', t('order.atWarehouse'), !!order.warehouse.at, order.warehouse.at));
                return rows;
              })}
            </ol>
          </div>
        )}

        {delivery?.confirmCode && !closed && order.status !== 'completed' && order.status !== 'delivered' ? (
          <div className="card stack" style={{ gap: 'var(--space-xs)' }}>
            <span className="muted">{t('delivery.code')}</span>
            <strong className="code ltr" data-testid="delivery-code">{delivery.confirmCode}</strong>
            <span className="hint">{t('delivery.codeHint')}</span>
          </div>
        ) : null}

        <div className="card stack" style={{ gap: 'var(--space-sm)' }}>
          <div className="money"><span className="muted">{t('checkout.items')}</span><span>{price(order.itemsTotal)}</span></div>
          {order.delivery ? <div className="money"><span className="muted">{order.distanceKm === null ? t('checkout.deliveryFeeFixed') : t('checkout.deliveryFee', { km: order.distanceKm })}</span><span>{price(order.deliveryFee)}</span></div> : null}
          {Number(order.buyerFee) > 0 ? <div className="money"><span className="muted">{t('orders.auctionFee')}</span><span>{price(order.buyerFee)}</span></div> : null}
          <div className="money"><span className="muted">{t('orders.deposit', { percent: order.depositPercent })}</span><span>{price(order.depositAmount)}</span></div>
          <div className="money strong"><span>{t(order.remainingPaidVia === 'online' ? 'orders.remainingPaidOnline' : order.remainingPaidVia === 'cod' ? 'orders.remainingPaidCod' : 'orders.remaining')}</span><span data-testid="order-remaining">{price(order.remainingAmount)}</span></div>
        </div>
        <p className="hint">{t('checkout.address')}: {order.address.city} · {order.address.details}</p>

        {error ? <p role="alert" className="notice notice-error">{t(error)}</p> : null}

        {order.status === 'pending_deposit' ? (
          <>
            <PayMethod value={method} onChange={setMethod} amount={order.depositAmount} />
            <button type="button" className="btn btn-brand" data-testid="pay-deposit" disabled={busy} onClick={() => act(() => api.orders.payDeposit(id, method))}>{t('orders.payDeposit')} · {price(order.depositAmount)}</button>
          </>
        ) : null}
        {canPayRemaining ? (
          <>
            <PayMethod value={method} onChange={setMethod} amount={order.remainingAmount} />
            <button type="button" className="btn btn-outline" data-testid="pay-remaining" disabled={busy} onClick={() => act(() => api.orders.payRemaining(id, method))}>{t('orders.payRemaining', { amount: price(order.remainingAmount) })}</button>
          </>
        ) : null}
        {order.status === 'delivered' ? (
          <>
            <button type="button" className="btn btn-brand" data-testid="confirm-received" disabled={busy} onClick={() => act(() => api.orders.confirmReceived(id))}>{t('orders.confirmReceived')}</button>
            <span className="hint">{t('orders.confirmReceivedHint')}</span>
            {order.issueReason ? <p className="notice notice-info">{t('orders.issueSent')}</p> : <button type="button" className="btn btn-link" onClick={() => setAsking('issue')}>{t('orders.reportIssue')}</button>}
          </>
        ) : null}
        {canCancel && asking !== 'cancel' ? <button type="button" className="btn btn-link" data-testid="cancel-order" onClick={() => setAsking('cancel')}>{t('orders.cancel')}</button> : null}
        {asking ? (
          <div className="card stack">
            <div className="field">
              <label htmlFor="reason">{t(asking === 'cancel' ? 'orders.cancelReason' : 'orders.issueReason')}</label>
              <textarea id="reason" className="input" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
              <span className="hint">{t('admin.reasonHint')}</span>
            </div>
            <div className="row">
              <button type="button" className="btn btn-ink" data-testid="send-reason" disabled={busy || reason.trim().length < 5} onClick={() => act(() => (asking === 'cancel' ? api.orders.cancel(id, reason.trim()) : api.orders.reportIssue(id, reason.trim())))}>
                {t(asking === 'cancel' ? 'orders.confirmCancel' : 'orders.sendIssue')}
              </button>
              <button type="button" className="btn btn-outline" onClick={() => setAsking(null)}>{t('admin.back')}</button>
            </div>
          </div>
        ) : null}
        {order.status !== 'pending_deposit' && !closed ? <p className="hint">{t(order.fundsStatus === 'released' ? 'orders.fundsReleased' : 'orders.fundsHeld')}</p> : null}
      </>
    );
  };

  return (
    <>
      <SiteHeader />
      <main className="container narrow stack">{body()}</main>
      <SiteFooter />
    </>
  );
}
