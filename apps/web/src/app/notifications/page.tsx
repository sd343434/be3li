'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { notificationKey, orderStatusKey, type AppNotification } from '@be3li/shared';
import { useAuth, useI18n } from '@be3li/web-kit';
import { SiteHeader } from '../SiteHeader';

export default function NotificationsPage() {
  const { status, api, refreshUser } = useAuth();
  const { t, locale } = useI18n();
  const router = useRouter();
  const [items, setItems] = useState<AppNotification[] | null>(null);

  useEffect(() => {
    if (status === 'signedOut') router.replace('/login');
    if (status !== 'signedIn') return;
    void (async () => {
      try {
        const list = await api.notifications.list();
        setItems(list.items);
        if (list.unread > 0) await api.notifications.markAllRead();
        await refreshUser();
      } catch {
        setItems([]);
      }
    })();
  }, [status, api, router, refreshUser]);

  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-u-nu-latn' : 'en', { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <>
      <SiteHeader />
      <main className="container">
        <div className="account stack">
          <h1>{t('notif.title')}</h1>
          {items === null ? (
            <p className="muted">{t('common.loading')}</p>
          ) : items.length === 0 ? (
            <p className="muted">{t('notif.empty')}</p>
          ) : (
            <ul className="stack" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {items.map((n) => (
                <li key={n.id} className="card" style={n.readAt ? { background: 'var(--color-surface)', border: '1px solid var(--color-border)' } : undefined}>
                  <p>{t(notificationKey(n.type), { title: n.data.title ?? '', number: n.data.number ?? '', status: n.data.status ? t(orderStatusKey(n.data.status)) : '' })}</p>
                  {n.data.reason ? <p className="muted">{t('notif.reason', { reason: n.data.reason })}</p> : null}
                  <p className="hint">{date.format(new Date(n.createdAt))}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </main>
    </>
  );
}
