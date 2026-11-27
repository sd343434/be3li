'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { ApiClientError, errorKey, roleKey, type MessageKey, type Role, type User } from '@be3li/shared';
import { Be3liLogo } from '@be3li/ui/web';
import { colors } from '@be3li/ui';
import { LanguageToggle, useAuth, useI18n } from '@be3li/web-kit';

const PAGE_SIZE = 25;
const ROLES: Role[] = ['buyer', 'seller', 'admin', 'courier'];
const ROLE_BADGE: Record<Role, string> = {
  buyer: 'badge-muted',
  seller: 'badge-brand',
  admin: 'badge-ink',
  courier: 'badge-delivery',
};

export default function UsersPage() {
  const { status, user: me, api, signOut } = useAuth();
  const { t, locale } = useI18n();
  const router = useRouter();

  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: User[]; total: number } | null>(null);
  const [error, setError] = useState<MessageKey | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);

  useEffect(() => {
    if (status === 'signedOut') router.replace('/login');
  }, [status, router]);

  const toError = (e: unknown): MessageKey =>
    e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error';

  const load = useCallback(async () => {
    try {
      setData(await api.admin.listUsers({ q: q.trim() || undefined, role: role || undefined, page }));
      setError(null);
    } catch (e) {
      setError(toError(e));
    }
  }, [api, q, role, page]);

  // Reload when filters change; typing in the search box waits a moment first.
  useEffect(() => {
    if (status !== 'signedIn') return;
    const timer = setTimeout(load, 250);
    return () => clearTimeout(timer);
  }, [status, load]);

  async function update(target: User, patch: { isActive?: boolean; role?: 'buyer' | 'admin' }) {
    setPendingId(target.id);
    try {
      await api.admin.updateUser(target.id, patch);
      await load();
    } catch (e) {
      setError(toError(e));
    } finally {
      setPendingId(null);
    }
  }

  if (status !== 'signedIn' || !me) {
    return <p className="container muted admin-main">{t('common.loading')}</p>;
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-u-nu-latn' : 'en', { dateStyle: 'medium' });

  return (
    <>
      <header className="admin-bar">
        <div className="container">
          <div className="row">
            <Be3liLogo size={24} color={colors.white} />
            <span className="title">{t('brand.admin')}</span>
          </div>
          <div className="row">
            <LanguageToggle />
            <button type="button" className="btn btn-small btn-brand" onClick={signOut}>
              {t('auth.logout')}
            </button>
          </div>
        </div>
      </header>

      <main className="container admin-main stack">
        <div className="pager">
          <h1>{t('admin.users')}</h1>
          {data ? <span className="muted">{t('admin.usersCount', { count: data.total })}</span> : null}
        </div>

        <div className="toolbar">
          <div className="field">
            <label htmlFor="q">{t('common.search')}</label>
            <input
              id="q"
              className="input"
              type="search"
              placeholder={t('admin.searchUsers')}
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <div className="field" style={{ flex: '0 0 auto' }}>
            <label htmlFor="role">{t('account.role')}</label>
            <select
              id="role"
              className="input"
              value={role}
              onChange={(e) => {
                setRole(e.target.value);
                setPage(1);
              }}
            >
              <option value="">{t('common.all')}</option>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {t(roleKey(r))}
                </option>
              ))}
            </select>
          </div>
        </div>

        {error ? (
          <div role="alert" className="notice notice-error">
            {t(error)}
          </div>
        ) : null}

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{t('account.name')}</th>
                <th>{t('account.phone')}</th>
                <th>{t('account.role')}</th>
                <th>{t('admin.status')}</th>
                <th>{t('admin.joined')}</th>
                <th>{t('admin.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {data?.items.map((u) => {
                const isMe = u.id === me.id;
                const busy = pendingId === u.id;
                return (
                  <tr key={u.id}>
                    <td>
                      {u.name ?? '—'} {isMe ? <span className="badge badge-muted">{t('admin.you')}</span> : null}
                    </td>
                    <td>
                      <span className="ltr">{u.phone}</span>
                    </td>
                    <td>
                      <span className={`badge ${ROLE_BADGE[u.role]}`}>{t(roleKey(u.role))}</span>
                    </td>
                    <td>
                      <span className={`badge ${u.isActive ? 'badge-used' : 'badge-danger'}`}>
                        {t(u.isActive ? 'common.active' : 'common.disabled')}
                      </span>
                    </td>
                    <td>{date.format(new Date(u.createdAt))}</td>
                    <td className="actions">
                      {isMe ? null : (
                        <>
                          <button
                            type="button"
                            className="btn btn-small btn-outline"
                            disabled={busy}
                            onClick={() => update(u, { isActive: !u.isActive })}
                          >
                            {t(u.isActive ? 'admin.disable' : 'admin.enable')}
                          </button>
                          {u.role === 'buyer' || u.role === 'admin' ? (
                            <button
                              type="button"
                              className="btn btn-small btn-outline"
                              disabled={busy}
                              onClick={() => update(u, { role: u.role === 'admin' ? 'buyer' : 'admin' })}
                            >
                              {t(u.role === 'admin' ? 'admin.removeAdmin' : 'admin.makeAdmin')}
                            </button>
                          ) : null}
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
              {data && data.items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="muted">
                    {t('admin.noUsers')}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>

        {pages > 1 ? (
          <div className="pager">
            <button type="button" className="btn btn-small btn-outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              {t('common.previous')}
            </button>
            <span className="muted ltr">
              {page} / {pages}
            </span>
            <button type="button" className="btn btn-small btn-outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>
              {t('common.next')}
            </button>
          </div>
        ) : null}
      </main>
    </>
  );
}
