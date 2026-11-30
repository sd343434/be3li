'use client';

import Link from 'next/link';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ApiClientError, errorKey, formatPrice, marketKey, type Address, type Banner, type ListingCard, type MessageKey, type PaymentMethod } from '@be3li/shared';
import { useAuth, useI18n, useRegions } from '@be3li/web-kit';

interface ShopValue {
  price(value: string | number): string;
  cartCount: number;
  refreshCart(): Promise<void>;
  /** Card payments are off until a gateway is connected. */
  cardEnabled: boolean;
}
const ShopContext = createContext<ShopValue | null>(null);

/** Currency for prices and the cart count in the header. */
export function ShopProvider({ currency: initial, children }: { currency: string | null; children: ReactNode }) {
  const { api, status } = useAuth();
  const { locale } = useI18n();
  const [currency, setCurrency] = useState(initial);
  const [cartCount, setCartCount] = useState(0);
  const [cardEnabled, setCardEnabled] = useState(false);

  useEffect(() => {
    void api.settings().then((s) => (setCurrency(s.currency), setCardEnabled(s.cardPaymentsEnabled))).catch(() => undefined);
  }, [api]);

  const refreshCart = useCallback(async () => {
    if (status !== 'signedIn') return setCartCount(0);
    try {
      setCartCount((await api.cart.list()).length);
    } catch {
      /* the header simply shows no count */
    }
  }, [api, status]);
  useEffect(() => {
    void refreshCart();
  }, [refreshCart]);

  const value = useMemo(() => ({ price: (v: string | number) => formatPrice(v, currency, locale), cartCount, refreshCart, cardEnabled }), [currency, locale, cartCount, refreshCart, cardEnabled]);
  return <ShopContext.Provider value={value}>{children}</ShopContext.Provider>;
}

export function useShop(): ShopValue {
  const value = useContext(ShopContext);
  if (!value) throw new Error('useShop must be used inside <ShopProvider>');
  return value;
}

export const toError = (e: unknown): MessageKey => (e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');

const two = (n: number) => String(n).padStart(2, '0');

/** Time left until `until`, ticking every second. Renders nothing until mounted, so server and browser agree. */
export function Countdown({ until, className }: { until: string; className?: string }) {
  const { t } = useI18n();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  if (now === null) return <span className={className}>&nbsp;</span>;
  const total = Math.max(0, Math.floor((new Date(until).getTime() - now) / 1000));
  const days = Math.floor(total / 86400);
  const clock = `${two(Math.floor((total % 86400) / 3600))}:${two(Math.floor((total % 3600) / 60))}:${two(total % 60)}`;
  return (
    <span className={className}>
      {days > 0 ? `${t('auction.days', { count: days })} ` : ''}
      <bdi dir="ltr">{clock}</bdi>
    </span>
  );
}

/** One tile of the listings grid. */
export function ListingTile({ listing }: { listing: ListingCard }) {
  const { t } = useI18n();
  const { api } = useAuth();
  const { price } = useShop();
  const auction = listing.auction;
  const open = auction && (auction.status === 'live' || auction.status === 'scheduled');
  return (
    <Link className="tile" data-testid="listing-tile" href={auction ? `/auction/${auction.id}` : `/listing/${listing.id}`}>
      <span className="tile-photo">
        {listing.coverImageId ? <img src={api.mediaUrl(listing.coverImageId)} alt="" loading="lazy" /> : null}
        <span className="tile-badges">
          <span className={`badge ${listing.market === 'new' ? 'badge-brand' : 'badge-used'}`}>{t(marketKey(listing.market))}</span>
          {listing.listingType === 'reel' ? <span className="badge badge-ink">{t('reels.badge')}</span> : null}
          {auction ? <span className="badge badge-auction">{t('auction.badge')}</span> : null}
          {listing.isRealEstate ? <span className="badge badge-muted">{t('listing.badgeRealEstate')}</span> : null}
        </span>
        {open ? (
          <span className="tile-clock">
            <span>{t(auction.status === 'live' ? 'auction.endsIn' : 'auction.startsIn')}</span>
            <Countdown until={auction.status === 'live' ? auction.endsAt : auction.startsAt} />
          </span>
        ) : null}
      </span>
      <span className="tile-body">
        <span className="tile-title">{listing.title}</span>
        <span className={`tile-price${auction ? ' is-auction' : ''}`}>{price(listing.price)}</span>
        <span className="hint">{auction ? (auction.bidCount > 0 ? t('auction.bidCount', { count: auction.bidCount }) : t('auction.startPrice')) : listing.city}</span>
      </span>
    </Link>
  );
}

/** Card or wallet, with the wallet's balance. */
export function PayMethod({ value, onChange, amount }: { value: PaymentMethod; onChange(method: PaymentMethod): void; amount: string | null }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const { price, cardEnabled } = useShop();
  const balance = user?.walletBalance ?? '0';
  const short = value === 'wallet' && amount !== null && Number(balance) < Number(amount);
  useEffect(() => {
    if (!cardEnabled && value === 'card') onChange('wallet');
  }, [cardEnabled, value, onChange]);
  if (!cardEnabled) {
    return (
      <div className="stack" data-testid="pay-wallet-only" style={{ gap: 'var(--space-xs)' }}>
        <strong>{t('pay.fromWallet')} · {price(balance)}</strong>
        <span className="hint">{t('cliq.walletOnly')}</span>
        {short ? <span className="notice notice-error">{t('error.wallet_insufficient')}</span> : null}
      </div>
    );
  }
  return (
    <div className="stack" style={{ gap: 'var(--space-sm)' }}>
      <strong>{t('pay.method')}</strong>
      <div className="row" role="radiogroup" aria-label={t('pay.method')} style={{ flexWrap: 'wrap' }}>
        {(['card', 'wallet'] as PaymentMethod[]).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={value === m} data-testid={`pay-${m}`} className={`chip${value === m ? ' is-on' : ''}`} onClick={() => onChange(m)}>
            {m === 'card' ? t('pay.card') : t('pay.wallet', { balance: price(balance) })}
          </button>
        ))}
      </div>
      {short ? <span className="hint">{t('error.wallet_insufficient')}</span> : null}
    </div>
  );
}

/** Pick a saved delivery address or add one, placed on the map by the browser's location. */
export function AddressPicker({ value, onChange }: { value: string | null; onChange(id: string | null): void }) {
  const regions = useRegions();
  const { t, locale } = useI18n();
  const { api, user } = useAuth();
  const [addresses, setAddresses] = useState<Address[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ label: '', governorate: '', city: '', details: '', phone: user?.phone ?? '' });
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);

  useEffect(() => {
    void api.addresses
      .list()
      .then((list) => {
        setAddresses(list);
        if (list.length === 0) setAdding(true);
        else if (!value) onChange(list[0].id);
      })
      .catch(() => setAddresses([]));
    // Runs once; the list is then kept in step locally.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api]);

  function locate() {
    setLocating(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setCoords({ lat: p.coords.latitude, lng: p.coords.longitude });
        setLocating(false);
      },
      () => {
        setError('error.location_denied');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  async function save() {
    if (!coords) return;
    setBusy(true);
    setError(null);
    try {
      const created = await api.addresses.create({ ...form, ...coords });
      setAddresses((list) => [...(list ?? []), created]);
      onChange(created.id);
      setAdding(false);
    } catch (e) {
      setError(toError(e));
    } finally {
      setBusy(false);
    }
  }

  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  const ready = form.label.trim().length >= 2 && form.governorate && form.city.trim().length >= 2 && form.details.trim().length >= 5 && form.phone.trim().length >= 9 && coords;

  return (
    <div className="stack">
      <h2>{t('checkout.address')}</h2>
      {addresses?.map((a) => (
        <label key={a.id} className={`option${value === a.id ? ' is-on' : ''}`} data-testid="address">
          <input type="radio" name="address" checked={value === a.id} onChange={() => onChange(a.id)} />
          <span>
            <strong>{a.label}</strong>
            <span className="hint" style={{ display: 'block' }}>{a.city} · {a.details}</span>
          </span>
        </label>
      ))}
      {adding ? (
        <div className="card stack">
          {addresses?.length === 0 ? <span className="muted">{t('checkout.noAddress')}</span> : null}
          <div className="field"><label htmlFor="a-label">{t('checkout.addressLabel')}</label><input id="a-label" className="input" value={form.label} onChange={set('label')} maxLength={40} /></div>
          <div className="field">
            <label htmlFor="a-gov">{t('address.governorate')}</label>
            <select id="a-gov" className="input" value={form.governorate} onChange={set('governorate')}>
              <option value="" />
              {regions.map((g) => <option key={g.id} value={g.id}>{locale === 'ar' ? g.ar : g.en}</option>)}
            </select>
          </div>
          <div className="field"><label htmlFor="a-city">{t('listing.city')}</label><input id="a-city" className="input" value={form.city} onChange={set('city')} maxLength={60} /></div>
          <div className="field"><label htmlFor="a-details">{t('checkout.addressDetails')}</label><input id="a-details" className="input" value={form.details} onChange={set('details')} maxLength={200} /></div>
          <div className="field"><label htmlFor="a-phone">{t('checkout.addressPhone')}</label><input id="a-phone" className="input ltr" inputMode="tel" value={form.phone} onChange={set('phone')} /></div>
          <button type="button" className="btn btn-outline" onClick={locate} disabled={locating}>{t(locating ? 'seller.locating' : 'seller.useMyLocation')}</button>
          {coords ? <span className="notice notice-success">{t('seller.locationSet', { coords: `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}` })}</span> : null}
          {error ? <span role="alert" className="notice notice-error">{t(error)}</span> : null}
          <button type="button" className="btn btn-ink" data-testid="address-save" onClick={save} disabled={!ready || busy}>{busy ? t('common.loading') : t('checkout.saveAddress')}</button>
        </div>
      ) : (
        <button type="button" className="btn btn-link" style={{ alignSelf: 'flex-start' }} onClick={() => setAdding(true)}>{t('checkout.addAddress')}</button>
      )}
    </div>
  );
}

/** Sends signed-out visitors to the login page; renders nothing until the session is known. */
export function useRequireLogin(): boolean {
  const { status } = useAuth();
  useEffect(() => {
    if (status === 'signedOut') window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
  }, [status]);
  return status === 'signedIn';
}

/** The admin team's ad banners for the top of the market, a category, or the auctions. Nothing when there is none. */
export function BannerStrip({ placement, categoryId }: { placement: 'home' | 'auctions'; categoryId?: string | null }) {
  const { t } = useI18n();
  const { api } = useAuth();
  const [banners, setBanners] = useState<Banner[]>([]);
  useEffect(() => {
    let cancelled = false;
    void api
      .banners(placement, categoryId)
      .then((list) => !cancelled && setBanners(list))
      .catch(() => !cancelled && setBanners([]));
    return () => {
      cancelled = true;
    };
  }, [api, placement, categoryId]);
  if (banners.length === 0) return null;
  return (
    <div className="banners" data-testid="banners">
      {banners.map((b) => {
        const image = <img src={api.mediaUrl(b.imageId)} alt={b.title || t('banner.ad')} />;
        const tag = <span className="banner-tag">{t('banner.ad')}</span>;
        return b.linkUrl ? (
          <a key={b.id} className="banner" data-testid="banner" href={b.linkUrl} {...(b.linkUrl.startsWith('/') ? {} : { target: '_blank', rel: 'noreferrer' })}>{image}{tag}</a>
        ) : (
          <div key={b.id} className="banner" data-testid="banner">{image}{tag}</div>
        );
      })}
    </div>
  );
}
