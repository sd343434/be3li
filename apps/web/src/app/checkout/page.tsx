'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { CheckoutQuote, DeliverySpeed, MessageKey, OrderItemInput, PaymentMethod } from '@be3li/shared';
import { useAuth, useI18n } from '@be3li/web-kit';
import { SiteFooter, SiteHeader } from '../SiteHeader';
import { AddressPicker, PayMethod, toError, useRequireLogin, useShop } from '../shop';

/** إتمام الطلب: العنوان، موعد التوصيل، الملخص، ودفع العربون. يشتري منتج واحد (?listing=) أو السلة كلها. */
export default function CheckoutPage() {
  const { t } = useI18n();
  const { api, refreshUser } = useAuth();
  const { price, refreshCart } = useShop();
  const ready = useRequireLogin();
  const [items, setItems] = useState<OrderItemInput[] | null>(null);
  const [addressId, setAddressId] = useState<string | null>(null);
  const [speed, setSpeed] = useState<DeliverySpeed>('next_day');
  const [method, setMethod] = useState<PaymentMethod>('card');
  const [quote, setQuote] = useState<CheckoutQuote | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!ready) return;
    const single = new URLSearchParams(window.location.search).get('listing');
    if (single) return setItems([{ listingId: single, quantity: 1 }]);
    void api.cart
      .list()
      .then((lines) => setItems(lines.filter((l) => l.available).map((l) => ({ listingId: l.listing.id, quantity: l.quantity }))))
      .catch(() => setItems([]));
  }, [api, ready]);

  useEffect(() => {
    if (!addressId || !items || items.length === 0) return setQuote(null);
    let cancelled = false;
    setError(null);
    api.orders
      .quote(items, addressId, speed)
      .then((q) => !cancelled && setQuote(q))
      .catch((e) => !cancelled && (setQuote(null), setError(toError(e))));
    return () => {
      cancelled = true;
    };
  }, [api, addressId, items, speed]);

  async function pay() {
    if (!addressId || !items) return;
    setBusy(true);
    setError(null);
    try {
      const orders = await api.orders.place(items, addressId, speed);
      // Each order is confirmed by its own deposit; one that fails stays in «طلباتي» waiting for it.
      for (const order of orders) await api.orders.payDeposit(order.id, method);
      await refreshUser();
      await refreshCart();
      setDone(true);
    } catch (e) {
      setError(toError(e));
    } finally {
      setBusy(false);
    }
  }

  const sameDay = quote?.orders.some((o) => o.sameDayAvailable) ?? false;

  return (
    <>
      <SiteHeader />
      <main className="container narrow stack">
        <h1>{t('checkout.title')}</h1>
        {done ? (
          <div className="empty" data-testid="checkout-done">
            <strong>{t('checkout.done')}</strong>
            <Link className="btn btn-brand" href="/orders">{t('checkout.viewOrders')}</Link>
          </div>
        ) : items === null ? (
          <p className="muted">{t('common.loading')}</p>
        ) : items.length === 0 ? (
          <div className="empty"><strong>{t('cart.empty')}</strong><Link className="btn btn-outline" href="/">{t('nav.home')}</Link></div>
        ) : (
          <>
            <AddressPicker value={addressId} onChange={setAddressId} />
            {quote ? (
              <>
                <div className="stack" style={{ gap: 'var(--space-sm)' }}>
                  <strong>{t('checkout.speed')}</strong>
                  <div className="row" style={{ flexWrap: 'wrap' }}>
                    <button type="button" className={`chip${speed === 'next_day' ? ' is-on' : ''}`} onClick={() => setSpeed('next_day')}>{t('speed.next_day')}</button>
                    {sameDay ? <button type="button" data-testid="speed-same-day" className={`chip${speed === 'same_day' ? ' is-on' : ''}`} onClick={() => setSpeed('same_day')}>{t('speed.same_day')}</button> : null}
                  </div>
                  {sameDay ? null : <span className="hint">{t('checkout.sameDayUnavailable')}</span>}
                </div>
                <h2>{t('checkout.summary')}</h2>
                {quote.orders.map((o, index) => (
                  <div key={index} className="card stack" data-testid="quote-order" style={{ gap: 'var(--space-sm)' }}>
                    <strong>{o.sellerName}</strong>
                    {o.items.map((item) => (
                      <div key={item.listingId} className="money"><span>{item.title} × {item.quantity}</span><span>{price(item.lineTotal)}</span></div>
                    ))}
                    <div className="money"><span className="muted">{o.delivery ? (o.distanceKm === null ? t('checkout.deliveryFeeFixed') : t('checkout.deliveryFee', { km: o.distanceKm })) : t('checkout.pickupFromSeller')}</span><span>{o.delivery ? price(o.deliveryFee) : '—'}</span></div>
                  </div>
                ))}
                <div className="card stack" style={{ gap: 'var(--space-sm)' }}>
                  <div className="money strong"><span>{t('checkout.depositNow', { percent: quote.orders[0].depositPercent })}</span><span data-testid="deposit-total">{price(quote.depositTotal)}</span></div>
                  <div className="money"><span className="muted">{t('checkout.remainingLater')}</span><span>{price(quote.remainingTotal)}</span></div>
                </div>
                <PayMethod value={method} onChange={setMethod} amount={quote.depositTotal} />
                <p className="hint">{t('checkout.depositNote')}</p>
              </>
            ) : null}
            {error ? <p role="alert" className="notice notice-error">{t(error)}</p> : null}
            <button type="button" className="btn btn-brand" data-testid="pay-deposit" onClick={pay} disabled={!quote || busy}>
              {busy ? t('common.loading') : t('checkout.payDeposit', { amount: quote ? price(quote.depositTotal) : '' })}
            </button>
            <p className="hint center">{t('checkout.mockNote')}</p>
          </>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
