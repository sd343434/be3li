'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { conditionKey, marketKey, type AuctionDetail, type AuctionStatus, type MessageKey, type PaymentMethod } from '@be3li/shared';
import { useAuth, useI18n } from '@be3li/web-kit';
import { AddressPicker, Countdown, PayMethod, toError, useShop } from '../../shop';

const STATUS: Record<AuctionStatus, MessageKey> = {
  scheduled: 'auction.scheduled',
  live: 'auction.live',
  awaiting_payment: 'auction.awaitingPayment',
  sold: 'auction.sold',
  unsold: 'auction.unsold',
  cancelled: 'auction.cancelled',
};

/** صفحة المزاد: السعر المباشر، العدّاد، رسوم الدخول، المزايدة، ودفع الفائز. */
export function AuctionView({ id, initial }: { id: string; initial: AuctionDetail | null }) {
  const { t, locale } = useI18n();
  const { api, status, user, refreshUser } = useAuth();
  const { price } = useShop();
  const router = useRouter();
  const [detail, setDetail] = useState<AuctionDetail | null | undefined>(initial ?? undefined);
  const [now, setNow] = useState(() => Date.now());
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('card');
  const [addressId, setAddressId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<MessageKey | null>(null);
  const [confirmBuy, setConfirmBuy] = useState(false);
  const touched = useRef(false);

  const load = useCallback(async () => {
    try {
      setDetail(await api.auctions.get(id));
    } catch {
      setDetail((current) => current ?? null);
    }
  }, [api, id]);

  // The server-rendered copy knows nothing of the viewer; reload once the session is known.
  useEffect(() => {
    if (status !== 'loading') void load();
  }, [load, status]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    let socket: WebSocket | null = null;
    let closed = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const connect = () => {
      socket = new WebSocket(api.auctions.socketUrl(id));
      socket.onmessage = () => void load();
      socket.onclose = () => {
        if (!closed) retry = setTimeout(connect, 3000);
      };
    };
    connect();
    const poll = setInterval(() => void load(), 20000);
    return () => {
      closed = true;
      clearInterval(timer);
      clearInterval(poll);
      clearTimeout(retry);
      socket?.close();
    };
  }, [api, id, load]);

  const auction = detail?.auction;
  const endsAt = auction ? new Date(auction.endsAt).getTime() : 0;
  const boundary = auction?.status === 'live' ? endsAt : auction?.status === 'scheduled' ? new Date(auction.startsAt).getTime() : 0;
  const passed = boundary > 0 && now >= boundary;
  useEffect(() => {
    if (!passed) return;
    const timer = setTimeout(() => void load(), 800);
    return () => clearTimeout(timer);
  }, [passed, load]);

  const minimum = detail?.nextMinimum;
  useEffect(() => {
    if (!minimum) return;
    setAmount((current) => (!touched.current || Number(current) < Number(minimum) ? String(Number(minimum)) : current));
  }, [minimum]);

  if (detail === undefined) return <p className="muted center">{t('common.loading')}</p>;
  if (detail === null || !auction) {
    return (
      <div className="empty">
        <strong>{t('listing.notFound')}</strong>
        <Link className="btn btn-outline" href="/">{t('nav.home')}</Link>
      </div>
    );
  }

  const { listing, bids, mine } = detail;
  const own = user?.id === listing.seller.id;
  const live = auction.status === 'live' && now < endsAt;
  const signedIn = status === 'signedIn';
  const increment = Number(auction.minIncrement);
  const quick = [0, 1, 2].map((steps) => Number((Number(detail.nextMinimum) + steps * increment).toFixed(3)));
  const buyNowOpen = live && auction.buyNowPrice !== null && (auction.currentBid === null || Number(auction.currentBid) < Number(auction.buyNowPrice));
  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-u-nu-latn' : 'en', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' });
  const login = () => router.push(`/login?next=${encodeURIComponent(`/auction/${id}`)}`);

  async function run(kind: string, action: () => Promise<unknown>) {
    if (!signedIn) return login();
    setBusy(kind);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(toError(e));
      await load();
    } finally {
      setBusy(null);
    }
  }
  const join = () => run('join', async () => { setDetail(await api.auctions.join(id, method)); await refreshUser(); });
  const placeBid = () => run('bid', async () => { setDetail(await api.auctions.bid(id, amount)); touched.current = false; });
  const buyNow = () => run('buy', async () => { setDetail(await api.auctions.buyNow(id)); setConfirmBuy(false); });
  const checkout = () => run('checkout', async () => { if (addressId) router.push(`/order/${(await api.auctions.checkout(id, addressId)).id}`); });

  return (
    <article className="product">
      <div className="gallery">
        <img src={api.mediaUrl(listing.imageIds[0])} alt={listing.title} />
      </div>

      <div className="stack product-info">
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <span className="badge badge-auction">{t('auction.badge')}</span>
          <span className={`badge ${listing.market === 'new' ? 'badge-brand' : 'badge-used'}`}>{t(marketKey(listing.market))}</span>
          {listing.condition ? <span className="badge badge-muted">{t(conditionKey(listing.condition))}</span> : null}
          <span className="badge badge-delivery">{t('listing.badgeDelivery')}</span>
        </div>
        <h1>{listing.title}</h1>

        <div className="auction-panel" data-testid="auction-panel">
          <div>
            <span className="muted">{t(auction.currentBid ? 'auction.currentBid' : 'auction.startPrice')}</span>
            <strong className="auction-price" data-testid="current-bid">{price(auction.currentBid ?? auction.startPrice)}</strong>
            <span className="muted" data-testid="bid-count">{auction.bidCount > 0 ? t('auction.bidCount', { count: auction.bidCount }) : t('auction.noBids')}</span>
          </div>
          <div className="auction-clock">
            {live || auction.status === 'scheduled' ? (
              <>
                <span className="muted">{t(live ? 'auction.endsIn' : 'auction.startsIn')}</span>
                <Countdown className="clock" until={live ? auction.endsAt : auction.startsAt} />
              </>
            ) : null}
            <span className={`badge ${live ? 'badge-auction' : 'badge-ink'}`} data-testid="auction-status">{t(auction.status === 'live' && !live ? 'auction.ended' : STATUS[auction.status])}</span>
          </div>
        </div>
        {live && mine.highest ? <p className="notice notice-success">{t('auction.youLead')}</p> : null}
        {live && bids.some((b) => b.mine) && !mine.highest ? <p className="notice notice-error">{t('auction.outbid')}</p> : null}

        {mine.offered && mine.offerExpiresAt ? (
          <div className="card stack won" data-testid="won">
            <h2>{t('auction.wonTitle')}</h2>
            <p>{t('auction.wonBody', { amount: price(mine.offeredAmount ?? '0') })}</p>
            <p className="row" style={{ justifyContent: 'space-between' }}>
              <span className="muted">{t('auction.payWithin')}</span>
              <Countdown className="clock danger" until={mine.offerExpiresAt} />
            </p>
            {mine.orderId ? (
              <Link className="btn btn-auction" data-testid="open-order" href={`/order/${mine.orderId}`}>{t('auction.openOrder')}</Link>
            ) : (
              <>
                <AddressPicker value={addressId} onChange={setAddressId} />
                <button type="button" className="btn btn-auction" data-testid="auction-checkout" onClick={checkout} disabled={!addressId || busy !== null}>{busy === 'checkout' ? t('common.loading') : t('auction.continueToPay')}</button>
              </>
            )}
          </div>
        ) : null}

        {live && own ? <p className="notice notice-info">{t('auction.ownAuction')}</p> : null}
        {live && !own ? (
          !signedIn ? (
            <button type="button" className="btn btn-auction" data-testid="login-to-bid" onClick={login}>{t('auction.loginToBid')}</button>
          ) : !mine.entered ? (
            <div className="card stack entry" data-testid="entry">
              <h2>{t('auction.entryTitle', { amount: price(detail.entryFee) })}</h2>
              <p className="muted">{t('auction.entryBody', { percent: detail.entryPercent })}</p>
              <PayMethod value={method} onChange={setMethod} amount={detail.entryFee} />
              {error ? <p role="alert" className="notice notice-error">{t(error)}</p> : null}
              <button type="button" className="btn btn-auction" data-testid="enter-auction" onClick={join} disabled={busy !== null}>{busy === 'join' ? t('common.loading') : t('auction.enter', { amount: price(detail.entryFee) })}</button>
            </div>
          ) : (
            <div className="stack">
              <span className="hint" data-testid="entered">✓ {t('auction.entered')}</span>
              <div className="row">
                {quick.map((value) => (
                  <button key={value} type="button" data-testid="quick-bid" className={`chip grow${Number(amount) === value ? ' is-auction' : ''}`} onClick={() => { touched.current = true; setAmount(String(value)); }}>{price(value)}</button>
                ))}
              </div>
              <div className="field">
                <label htmlFor="bid">{t('auction.yourBid')}</label>
                <input id="bid" data-testid="bid-amount" className="input ltr" inputMode="decimal" value={amount} onChange={(e) => { touched.current = true; setAmount(e.target.value.replace(/[^0-9.]/g, '')); }} />
                <span className="hint">{t('auction.nextMinimum', { amount: price(detail.nextMinimum) })}</span>
              </div>
              {error ? <p role="alert" className="notice notice-error">{t(error)}</p> : null}
              <button type="button" className="btn btn-auction" data-testid="place-bid" onClick={placeBid} disabled={busy !== null || !(Number(amount) >= Number(detail.nextMinimum))}>
                {busy === 'bid' ? t('common.loading') : `${t('auction.placeBid')} · ${price(amount || '0')}`}
              </button>
              {buyNowOpen ? (
                confirmBuy ? (
                  <div className="row">
                    <button type="button" className="btn btn-ink grow" data-testid="buy-now-confirm" onClick={buyNow} disabled={busy !== null}>{t('auction.buyNowConfirm')}</button>
                    <button type="button" className="btn btn-outline grow" onClick={() => setConfirmBuy(false)}>{t('admin.cancel')}</button>
                  </div>
                ) : (
                  <button type="button" className="btn btn-outline" data-testid="buy-now" onClick={() => setConfirmBuy(true)}>{t('auction.buyNow', { amount: price(auction.buyNowPrice ?? '0') })}</button>
                )
              ) : null}
            </div>
          )
        ) : null}
        {live ? <p className="hint">{t('auction.depositNote')} {t('auction.extendNote')}</p> : null}

        <section>
          <h2>{t('auction.history')}</h2>
          {bids.length === 0 ? (
            <p className="muted">{t('auction.noBids')}</p>
          ) : (
            <ul className="bids">
              {bids.map((b, index) => (
                <li key={`${b.createdAt}-${b.amount}`} data-testid="bid-row" className={index === 0 ? 'is-top' : ''}>
                  <span><strong>{b.mine ? t('auction.you') : b.bidder}</strong> <span className="hint">{date.format(new Date(b.createdAt))}</span></span>
                  <strong>{price(b.amount)}</strong>
                </li>
              ))}
            </ul>
          )}
        </section>

        <dl className="specs">
          <div><dt>{t('auction.startPrice')}</dt><dd>{price(auction.startPrice)}</dd></div>
          <div><dt>{t('auction.minIncrement')}</dt><dd>{price(auction.minIncrement)}</dd></div>
          <div><dt>{t('auction.buyerFee')}</dt><dd>{price(detail.buyerFee)}</dd></div>
          <div><dt>{t('listing.seller')}</dt><dd>{listing.seller.businessName}</dd></div>
        </dl>
        <p className="pre">{listing.description}</p>
      </div>
    </article>
  );
}
