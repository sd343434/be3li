'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiClientError, errorKey, type AdminChat, type AdminReport, type MessageKey } from '@be3li/shared';
import { useAuth, useI18n } from '@be3li/web-kit';
import { AdminShell } from '../AdminShell';

type Tab = 'open' | 'resolved' | 'dismissed';
const TABS: { id: Tab; label: MessageKey }[] = [
  { id: 'open', label: 'admin.reportsOpen' },
  { id: 'resolved', label: 'admin.reportsResolved' },
  { id: 'dismissed', label: 'admin.reportsDismissed' },
];
const TARGET: Record<AdminReport['targetType'], MessageKey> = { listing: 'admin.targetListing', user: 'admin.targetUser', message: 'admin.targetMessage' };

/** Reports from users: read what was reported, act with the usual tools, then close the report. */
export default function ReportsPage() {
  const { status, api } = useAuth();
  const { t, locale } = useI18n();
  const [tab, setTab] = useState<Tab>('open');
  const [reports, setReports] = useState<AdminReport[] | null>(null);
  const [chat, setChat] = useState<{ reportId: string; data: AdminChat } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<MessageKey | null>(null);

  const load = useCallback(async () => {
    try {
      setReports(await api.admin.listReports(tab));
    } catch (e) {
      setError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');
    }
  }, [api, tab]);
  useEffect(() => {
    if (status === 'signedIn') void load();
  }, [status, load]);

  async function act(id: string, action: () => Promise<unknown>) {
    setBusy(id);
    setError(null);
    try {
      await action();
      await load();
    } catch (e) {
      setError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');
    } finally {
      setBusy(null);
    }
  }

  const close = (r: AdminReport, to: 'resolved' | 'dismissed') => {
    const note = window.prompt(t('admin.reportNote')) ?? undefined;
    void act(r.id, () => api.admin.closeReport(r.id, to, note));
  };
  const hide = (r: AdminReport) => {
    const reason = window.prompt(t('admin.hideReason'))?.trim();
    if (!reason || reason.length < 5 || !r.target.listingId) return;
    void act(r.id, async () => {
      await api.admin.hideListing(r.target.listingId!, reason);
      await api.admin.closeReport(r.id, 'resolved', reason);
    });
  };
  const disable = (r: AdminReport) => {
    if (!r.target.userId || !window.confirm(`${t('admin.disableReported')}: ${r.target.userName ?? ''}`)) return;
    void act(r.id, async () => {
      await api.admin.updateUser(r.target.userId!, { isActive: false });
      await api.admin.closeReport(r.id, 'resolved', t('admin.disableReported'));
    });
  };
  const readChat = async (r: AdminReport) => {
    if (chat?.reportId === r.id) return setChat(null);
    if (r.target.conversationId) setChat({ reportId: r.id, data: await api.admin.readChat(r.target.conversationId) });
  };

  const time = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-u-nu-latn' : 'en', { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <AdminShell>
      <h1>{t('admin.reports')}</h1>
      <div className="row" role="tablist" style={{ flexWrap: 'wrap' }}>
        {TABS.map((item) => (
          <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} className={`btn btn-small ${tab === item.id ? 'btn-ink' : 'btn-outline'}`} onClick={() => { setTab(item.id); setReports(null); }}>
            {t(item.label)}
          </button>
        ))}
      </div>
      {error ? <div role="alert" className="notice notice-error">{t(error)}</div> : null}

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{t('admin.reportTarget')}</th>
              <th>{t('report.reason')}</th>
              <th>{t('admin.reporter')}</th>
              <th>{t('admin.submitted')}</th>
              <th>{t('admin.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {reports?.map((r) => (
              <tr key={r.id} data-testid="report-row">
                <td>
                  <span className="badge badge-muted">{t(TARGET[r.targetType])}</span>
                  <strong style={{ display: 'block' }}>{r.target.label}</strong>
                  {r.target.userName && r.targetType !== 'user' ? <span className="hint" style={{ display: 'block' }}>{r.target.userName}</span> : null}
                  {r.target.listingStatus === 'hidden' ? <span className="badge badge-danger">{t('admin.hidden')}</span> : null}
                  {chat?.reportId === r.id ? (
                    <div className="card stack" data-testid="report-chat" style={{ marginTop: 8, gap: 6 }}>
                      <span className="hint">{chat.data.listingTitle} · {t('admin.chatBuyer')}: {chat.data.buyer} · {t('admin.chatSeller')}: {chat.data.seller}</span>
                      {chat.data.messages.map((m) => (
                        <span key={m.id}><strong>{t(m.sender === 'buyer' ? 'admin.chatBuyer' : 'admin.chatSeller')}:</strong> {m.body || '📷'}</span>
                      ))}
                    </div>
                  ) : null}
                </td>
                <td>
                  {t(`report.reason.${r.reason}`)}
                  {r.details ? <span className="hint" style={{ display: 'block' }}>{r.details}</span> : null}
                  {r.adminNote ? <span className="hint" style={{ display: 'block' }}>↳ {r.adminNote}</span> : null}
                </td>
                <td>{r.reporter}</td>
                <td>{time.format(new Date(r.createdAt))}</td>
                <td>
                  <span className="row" style={{ flexWrap: 'wrap' }}>
                    {r.target.conversationId ? <button type="button" className="btn btn-small btn-outline" onClick={() => readChat(r)}>{t('admin.openChat')}</button> : null}
                    {r.status === 'open' ? (
                      <>
                        {r.target.listingId && r.target.listingStatus === 'active' ? <button type="button" className="btn btn-small btn-ink" disabled={busy === r.id} onClick={() => hide(r)}>{t('admin.hideReported')}</button> : null}
                        {r.targetType !== 'listing' && r.target.userId ? <button type="button" className="btn btn-small btn-ink" disabled={busy === r.id} onClick={() => disable(r)}>{t('admin.disableReported')}</button> : null}
                        <button type="button" className="btn btn-small btn-outline" disabled={busy === r.id} onClick={() => close(r, 'resolved')}>{t('admin.reportResolve')}</button>
                        <button type="button" className="btn btn-small btn-outline" disabled={busy === r.id} onClick={() => close(r, 'dismissed')}>{t('admin.reportDismiss')}</button>
                      </>
                    ) : null}
                  </span>
                </td>
              </tr>
            ))}
            {reports && reports.length === 0 ? <tr><td colSpan={5} className="muted">{t('admin.noReports')}</td></tr> : null}
          </tbody>
        </table>
      </div>
    </AdminShell>
  );
}
