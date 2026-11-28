'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiClientError, errorKey, formatPrice, roleKey, sellerStatusKey, type MessageKey, type Role, type User } from '@be3li/shared';
import { useAuth, useI18n } from '@be3li/web-kit';
import { AdminShell } from '../AdminShell';

const PAGE_SIZE = 25;
const ROLES: Role[] = ['buyer', 'seller', 'admin', 'courier'];
const ROLE_BADGE: Record<Role, string> = {
  buyer: 'badge-muted',
  seller: 'badge-brand',
  admin: 'badge-ink',
  courier: 'badge-delivery',
  dispatcher: 'badge-delivery',
};

export default function UsersPage() {
  const { status, user: me, api } = useAuth();
  const { t, locale } = useI18n();

  const [q, setQ] = useState('');

  // The search box in the top bar lands here with ?q=…
  useEffect(() => {
    const initial = new URLSearchParams(window.location.search).get('q');
    if (initial) setQ(initial);
  }, []);
  const [role, setRole] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: User[]; total: number } | null>(null);
  const [error, setError] = useState<MessageKey | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [currency, setCurrency] = useState<string | null>(null);

  useEffect(() => {
    void api.settings().then((s) => setCurrency(s.currency)).catch(() => undefined);
  }, [api]);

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

  async function act(target: User, action: () => Promise<unknown>) {
    setPendingId(target.id);
    try {
      await action();
      await load();
    } catch (e) {
      setError(toError(e));
    } finally {
      setPendingId(null);
    }
  }

  const update = (target: User, patch: { isActive?: boolean; role?: 'buyer' | 'admin' }) =>
    act(target, () => api.admin.updateUser(target.id, patch));

  function commission(target: User) {
    const answer = window.prompt(t('admin.sellerCommissionPrompt'), target.commissionPercent === null ? '' : String(target.commissionPercent));
    if (answer === null) return;
    const percent = answer.trim() === '' ? null : Number(answer);
    if (percent !== null && (!Number.isFinite(percent) || percent < 0 || percent > 50)) return setError('error.validation_failed');
    void act(target, () => api.admin.setSellerCommission(target.id, percent));
  }

  function wallet(target: User) {
    const answer = window.prompt(t('admin.walletPromptAmount'));
    if (!answer) return;
    const amount = Number(answer);
    if (!Number.isFinite(amount) || amount === 0) return setError('error.wallet_invalid');
    // Money moved by hand always carries a reason the user can see.
    const reason = window.prompt(t('admin.walletPromptReason'))?.trim();
    if (!reason) return;
    if (reason.length < 5) return setError('error.validation_failed');
    void act(target, () => api.admin.adjustWallet(target.id, amount, reason));
  }

  function suspend(target: User) {
    // The reason is sent to the seller, so it is required.
    const reason = window.prompt(t('admin.suspendReason'))?.trim();
    if (!reason) return;
    if (reason.length < 5) return setError('error.validation_failed');
    void act(target, () => api.admin.suspendSeller(target.id, reason));
  }

  if (!me) return <AdminShell>{null}</AdminShell>;

  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-u-nu-latn' : 'en', { dateStyle: 'medium' });

  return (
    <AdminShell>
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
                      <span className={`badge ${ROLE_BADGE[u.role]}`}>{t(roleKey(u.role))}</span>{' '}
                      {u.sellerStatus !== 'none' ? (
                        <span className={`badge ${u.sellerStatus === 'suspended' || u.sellerStatus === 'rejected' ? 'badge-danger' : 'badge-muted'}`}>
                          {t(sellerStatusKey(u.sellerStatus))}
                        </span>
                      ) : null}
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
                          {u.role === 'buyer' || u.role === 'seller' ? (
                            <button type="button" className="btn btn-small btn-outline" disabled={busy} onClick={() => wallet(u)}>
                              {t('admin.walletBalance', { amount: formatPrice(u.walletBalance, currency, locale) })}
                            </button>
                          ) : null}
                          {u.role === 'seller' ? (
                            <button type="button" className="btn btn-small btn-outline" disabled={busy} onClick={() => commission(u)}>
                              {u.commissionPercent === null ? t('admin.sellerCommissionDefault') : t('admin.sellerCommission', { percent: u.commissionPercent })}
                            </button>
                          ) : null}
                          {u.role === 'seller' && u.sellerStatus === 'approved' ? (
                            <button type="button" className="btn btn-small btn-outline" disabled={busy} onClick={() => suspend(u)}>
                              {t('admin.suspendSeller')}
                            </button>
                          ) : null}
                          {u.role === 'seller' && u.sellerStatus === 'suspended' ? (
                            <button type="button" className="btn btn-small btn-outline" disabled={busy} onClick={() => act(u, () => api.admin.reinstateSeller(u.id))}>
                              {t('admin.reinstateSeller')}
                            </button>
                          ) : null}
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
    </AdminShell>
  );
}
