'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type { CartLine } from '@be3li/shared';
import { useAuth, useI18n } from '@be3li/web-kit';
import { SiteFooter, SiteHeader } from '../SiteHeader';
import { useRequireLogin, useShop } from '../shop';

export default function CartPage() {
  const { t } = useI18n();
  const { api } = useAuth();
  const { price, refreshCart } = useShop();
  const ready = useRequireLogin();
  const [lines, setLines] = useState<CartLine[] | null>(null);

  const load = useCallback(async () => {
    setLines(await api.cart.list().catch(() => []));
    await refreshCart();
  }, [api, refreshCart]);
  useEffect(() => {
    if (ready) void load();
  }, [ready, load]);

  const change = async (line: CartLine, quantity: number) => {
    if (quantity < 1) await api.cart.remove(line.listing.id);
    else await api.cart.set(line.listing.id, quantity).catch(() => undefined);
    await load();
  };
  const buyable = lines?.filter((l) => l.available) ?? [];
  const total = buyable.reduce((sum, l) => sum + Number(l.listing.price) * l.quantity, 0);

  return (
    <>
      <SiteHeader />
      <main className="container narrow stack">
        <h1>{t('cart.title')}</h1>
        {lines === null ? (
          <p className="muted">{t('common.loading')}</p>
        ) : lines.length === 0 ? (
          <div className="empty" data-testid="empty">
            <strong>{t('cart.empty')}</strong>
            <Link className="btn btn-outline" href="/">{t('nav.home')}</Link>
          </div>
        ) : (
          <>
            {lines.map((line) => (
              <div key={line.listing.id} className="line" data-testid="cart-line">
                {line.listing.coverImageId ? <img src={api.mediaUrl(line.listing.coverImageId)} alt="" /> : <span className="line-blank" />}
                <div className="grow">
                  <Link href={`/listing/${line.listing.id}`}><strong>{line.listing.title}</strong></Link>
                  <span className="hint" style={{ display: 'block' }}>{line.available ? price(line.listing.price) : t('cart.unavailable')}</span>
                </div>
                <div className="qty">
                  <button type="button" aria-label="−" onClick={() => change(line, line.quantity - 1)}>−</button>
                  <span aria-label={t('cart.quantity')}>{line.quantity}</span>
                  <button type="button" aria-label="+" onClick={() => change(line, line.quantity + 1)}>+</button>
                </div>
                <button type="button" className="btn btn-link" onClick={() => change(line, 0)}>{t('cart.remove')}</button>
              </div>
            ))}
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <strong>{t('checkout.total')}</strong>
              <strong>{price(total)}</strong>
            </div>
            <Link className={`btn btn-brand${buyable.length === 0 ? ' is-disabled' : ''}`} data-testid="go-checkout" href="/checkout" aria-disabled={buyable.length === 0}>{t('cart.checkout')}</Link>
          </>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
