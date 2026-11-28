'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { orderStatusKey, type Order } from '@be3li/shared';
import { useAuth, useI18n } from '@be3li/web-kit';
import { SiteFooter, SiteHeader } from '../SiteHeader';
import { useRequireLogin, useShop } from '../shop';

export default function OrdersPage() {
  const { t, locale } = useI18n();
  const { api } = useAuth();
  const { price } = useShop();
  const ready = useRequireLogin();
  const [orders, setOrders] = useState<Order[] | null>(null);

  useEffect(() => {
    if (ready) void api.orders.mine().then(setOrders).catch(() => setOrders([]));
  }, [api, ready]);

  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-u-nu-latn' : 'en', { dateStyle: 'medium' });
  return (
    <>
      <SiteHeader />
      <main className="container narrow stack">
        <h1>{t('orders.title')}</h1>
        {orders === null ? (
          <p className="muted">{t('common.loading')}</p>
        ) : orders.length === 0 ? (
          <div className="empty" data-testid="empty"><strong>{t('orders.empty')}</strong><Link className="btn btn-outline" href="/">{t('nav.home')}</Link></div>
        ) : (
          orders.map((o) => (
            <Link key={o.id} className="line order-link" data-testid="order-row" href={`/order/${o.id}`}>
              {o.items[0]?.coverImageId ? <img src={api.mediaUrl(o.items[0].coverImageId)} alt="" /> : <span className="line-blank" />}
              <span className="grow">
                <strong>{t('orders.number', { number: o.number })}</strong>
                <span className="hint" style={{ display: 'block' }}>{o.items[0]?.title}{o.items.length > 1 ? ` · ${t('orders.itemsCount', { count: o.items.length })}` : ''} · {date.format(new Date(o.createdAt))}</span>
              </span>
              <span style={{ textAlign: 'end' }}>
                <span className="badge badge-muted">{t(orderStatusKey(o.status))}</span>
                <strong style={{ display: 'block' }}>{price(o.itemsTotal)}</strong>
              </span>
            </Link>
          ))
        )}
      </main>
      <SiteFooter />
    </>
  );
}
