'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { ApiClientError, errorKey, type AdminSellerApplication, type ApplicationStatus, type MessageKey } from '@be3li/shared';
import { useAuth, useI18n } from '@be3li/web-kit';
import { AdminShell } from '../AdminShell';

const STATUSES: ApplicationStatus[] = ['pending', 'approved', 'rejected'];

/** Seller applications: the review queue, oldest first. */
export default function ApplicationsPage() {
  const { status, api } = useAuth();
  const { t, locale } = useI18n();
  const [filter, setFilter] = useState<ApplicationStatus>('pending');
  const [data, setData] = useState<{ items: AdminSellerApplication[]; total: number } | null>(null);
  const [error, setError] = useState<MessageKey | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api.admin.listApplications(filter));
      setError(null);
    } catch (e) {
      setError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');
    }
  }, [api, filter]);

  useEffect(() => {
    if (status === 'signedIn') void load();
  }, [status, load]);

  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-u-nu-latn' : 'en', { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <AdminShell>
      <div className="pager">
        <h1>{t('admin.applications')}</h1>
        {data ? <span className="muted ltr">{data.total}</span> : null}
      </div>

      <div className="tabs">
        {STATUSES.map((s) => (
          <button
            key={s}
            type="button"
            className="btn btn-small btn-outline"
            aria-pressed={filter === s}
            onClick={() => {
              setData(null);
              setFilter(s);
            }}
          >
            {t(`admin.${s}`)}
          </button>
        ))}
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
              <th>{t('seller.businessName')}</th>
              <th>{t('admin.applicant')}</th>
              <th>{t('seller.city')}</th>
              <th>{t('seller.activityType')}</th>
              <th>{t('admin.submitted')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {data?.items.map((a) => (
              <tr key={a.id}>
                <td>{a.businessName}</td>
                <td>
                  {a.user.name ?? '—'} <span className="ltr muted">{a.user.phone}</span>
                </td>
                <td>{a.city}</td>
                <td>{a.activityType}</td>
                <td>{date.format(new Date(a.createdAt))}</td>
                <td>
                  <Link className="btn btn-small btn-ink" href={`/applications/${a.id}`}>
                    {t('admin.review')}
                  </Link>
                </td>
              </tr>
            ))}
            {data && data.items.length === 0 ? (
              <tr>
                <td colSpan={6} className="muted">
                  {t('admin.noApplications')}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </AdminShell>
  );
}
