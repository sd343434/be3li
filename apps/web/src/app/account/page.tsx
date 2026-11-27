'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiClientError, errorKey, roleKey, sellerStatusKey, type MessageKey } from '@be3li/shared';
import { useAuth, useI18n } from '@be3li/web-kit';
import { SiteHeader } from '../SiteHeader';

export default function AccountPage() {
  const { status, user, api, setUser, signOut, refreshUser } = useAuth();
  const { t, locale } = useI18n();
  const router = useRouter();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ key: MessageKey; ok: boolean } | null>(null);

  useEffect(() => {
    if (status === 'signedOut') router.replace('/login');
  }, [status, router]);

  useEffect(() => {
    setName(user?.name ?? '');
  }, [user?.name]);

  // Pick up a review decision made since the page was last opened.
  useEffect(() => {
    if (status === 'signedIn') void refreshUser();
  }, [status, refreshUser]);

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      setUser(await api.updateMe({ name: name.trim(), locale }));
      setMessage({ key: 'account.saved', ok: true });
    } catch (e) {
      setMessage({ key: e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error', ok: false });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <SiteHeader />
      <main className="container">
        {!user ? (
          <p className="muted account">{t('common.loading')}</p>
        ) : (
          <div className="account stack">
            <h1>{t('account.title')}</h1>
            <dl className="card" style={{ margin: 0 }}>
              <div className="kv">
                <dt>{t('account.phone')}</dt>
                <dd className="ltr">{user.phone}</dd>
              </div>
              <div className="kv">
                <dt>{t('account.role')}</dt>
                <dd>{t(roleKey(user.role))}</dd>
              </div>
              <div className="kv">
                <dt>{t('account.sellerStatus')}</dt>
                <dd>{t(sellerStatusKey(user.sellerStatus))}</dd>
              </div>
            </dl>
            {user.role === 'buyer' || user.role === 'seller' ? (
              <Link className={`btn btn-block ${user.sellerStatus === 'none' ? 'btn-brand' : 'btn-outline'}`} href="/sell">
                {t(user.sellerStatus === 'none' ? 'seller.applyCta' : 'seller.applyTitle')}
              </Link>
            ) : null}
            <form className="stack" onSubmit={save}>
              <div className="field">
                <label htmlFor="name">{t('account.name')}</label>
                <input
                  id="name"
                  className="input"
                  value={name}
                  maxLength={60}
                  placeholder={t('account.namePlaceholder')}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              {message ? (
                <div role={message.ok ? 'status' : 'alert'} className={`notice ${message.ok ? 'notice-success' : 'notice-error'}`}>
                  {t(message.key)}
                </div>
              ) : null}
              <button className="btn btn-ink btn-block" disabled={busy || name.trim().length < 2}>
                {busy ? t('common.loading') : t('account.save')}
              </button>
            </form>
            <button type="button" className="btn btn-outline btn-block" onClick={signOut}>
              {t('auth.logout')}
            </button>
          </div>
        )}
      </main>
    </>
  );
}
