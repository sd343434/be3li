'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  ApiClientError,
  errorKey,
  type AdminSellerApplication,
  type MessageKey,
  type UploadRef,
} from '@be3li/shared';
import { useAuth, useI18n, useRegions } from '@be3li/web-kit';
import { AdminShell } from '../../AdminShell';

/** Shows a private document. It is fetched with the admin's session, never by a public link. */
function DocumentView({ title, file }: { title: string; file: UploadRef | null }) {
  const { api } = useAuth();
  const { t } = useI18n();
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!file) return;
    let objectUrl: string | null = null;
    let cancelled = false;
    api
      .downloadDocument(file.id)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [api, file]);

  return (
    <section className="card stack">
      <h2>{title}</h2>
      {!file ? (
        <p className="muted">{t('admin.notProvided')}</p>
      ) : failed ? (
        <p role="alert" className="notice notice-error">{t('error.internal_error')}</p>
      ) : !url ? (
        <p className="muted">{t('common.loading')}</p>
      ) : (
        <>
          {file.mimeType === 'application/pdf' ? (
            <iframe className="doc-preview" src={url} title={title} />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="doc-preview" src={url} alt={title} />
          )}
          <a className="btn btn-small btn-outline" href={url} target="_blank" rel="noreferrer">
            {t('admin.viewDocument')}
          </a>
        </>
      )}
    </section>
  );
}

export default function ApplicationPage() {
  const { id } = useParams<{ id: string }>();
  const { status, api } = useAuth();
  const { t, locale } = useI18n();
  const regions = useRegions();
  const [app, setApp] = useState<AdminSellerApplication | null>(null);
  const [error, setError] = useState<MessageKey | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const toError = (e: unknown): MessageKey =>
    e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error';

  const load = useCallback(async () => {
    try {
      setApp(await api.admin.getApplication(id));
    } catch (e) {
      setError(toError(e));
    }
  }, [api, id]);

  useEffect(() => {
    if (status === 'signedIn') void load();
  }, [status, load]);

  async function decide(action: () => Promise<AdminSellerApplication>) {
    setBusy(true);
    setError(null);
    try {
      setApp(await action());
      setRejecting(false);
    } catch (e) {
      setError(toError(e));
      // Someone else may have decided meanwhile: show the current state.
      void load();
    } finally {
      setBusy(false);
    }
  }

  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-u-nu-latn' : 'en', { dateStyle: 'medium', timeStyle: 'short' });
  const badge = { pending: 'badge-delivery', approved: 'badge-used', rejected: 'badge-danger' } as const;

  return (
    <AdminShell>
      <Link href="/applications" className="btn btn-link" style={{ alignSelf: 'flex-start' }}>
        {t('admin.back')}
      </Link>
      {error ? (
        <div role="alert" className="notice notice-error">
          {t(error)}
        </div>
      ) : null}
      {!app ? (
        error ? null : <p className="muted">{t('common.loading')}</p>
      ) : (
        <>
          <div className="pager">
            <h1>{app.businessName}</h1>
            <span className={`badge ${badge[app.status]}`}>{t(`admin.${app.status}`)}</span>
          </div>

          <div className="detail-grid">
            <section className="card">
              <h2>{t('admin.applicant')}</h2>
              <dl style={{ margin: 0 }}>
                <div className="kv"><dt>{t('account.name')}</dt><dd>{app.user.name ?? '—'}</dd></div>
                <div className="kv"><dt>{t('account.phone')}</dt><dd className="ltr">{app.user.phone}</dd></div>
                <div className="kv"><dt>{t('seller.contactPhone')}</dt><dd className="ltr">{app.contactPhone}</dd></div>
                <div className="kv"><dt>{t('seller.activityType')}</dt><dd>{app.activityType}</dd></div>
                <div className="kv"><dt>{t('address.governorate')}</dt><dd>{regions.find((g) => g.id === app.governorate)?.[locale === 'ar' ? 'ar' : 'en'] ?? app.governorate ?? '—'}</dd></div>
                <div className="kv"><dt>{t('seller.city')}</dt><dd>{app.city}</dd></div>
                <div className="kv"><dt>{t('seller.address')}</dt><dd>{app.address}</dd></div>
                <div className="kv"><dt>{t('admin.submitted')}</dt><dd>{date.format(new Date(app.createdAt))}</dd></div>
              </dl>
              {app.previousApplications > 0 ? (
                <p className="notice notice-info">{t('admin.previousApplications', { count: app.previousApplications })}</p>
              ) : null}
            </section>

            <section className="card stack">
              <h2>{t('seller.pickup')}</h2>
              <p>{app.pickupAddress}</p>
              <p className="muted ltr" style={{ textAlign: 'start' }}>
                {app.pickupLat.toFixed(5)}, {app.pickupLng.toFixed(5)}
              </p>
              <a
                className="btn btn-small btn-outline"
                style={{ alignSelf: 'flex-start' }}
                href={`https://www.openstreetmap.org/?mlat=${app.pickupLat}&mlon=${app.pickupLng}#map=17/${app.pickupLat}/${app.pickupLng}`}
                target="_blank"
                rel="noreferrer"
              >
                {t('admin.openMap')}
              </a>
            </section>

            <DocumentView title={t('seller.idDocument')} file={app.idDocument} />
            <DocumentView title={t('seller.commercialRegister')} file={app.commercialRegister} />
          </div>

          {app.status === 'rejected' && app.rejectReason ? (
            <p className="notice notice-error">{t('seller.rejectedBody', { reason: app.rejectReason })}</p>
          ) : null}

          {app.status === 'pending' ? (
            rejecting ? (
              <form
                className="stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  void decide(() => api.admin.rejectApplication(app.id, reason.trim()));
                }}
              >
                <div className="field">
                  <label htmlFor="reason">{t('admin.rejectReason')}</label>
                  <textarea id="reason" className="input" value={reason} maxLength={500} autoFocus onChange={(e) => setReason(e.target.value)} />
                  <span className="hint">{t('admin.reasonHint')}</span>
                </div>
                <div className="decision">
                  <button className="btn btn-ink" disabled={busy || reason.trim().length < 5}>
                    {t('admin.confirmReject')}
                  </button>
                  <button type="button" className="btn btn-outline" onClick={() => setRejecting(false)}>
                    {t('admin.cancel')}
                  </button>
                </div>
              </form>
            ) : (
              <div className="decision">
                <button type="button" className="btn btn-brand" disabled={busy} onClick={() => decide(() => api.admin.approveApplication(app.id))}>
                  {t('admin.approve')}
                </button>
                <button type="button" className="btn btn-outline" disabled={busy} onClick={() => setRejecting(true)}>
                  {t('admin.reject')}
                </button>
              </div>
            )
          ) : null}
        </>
      )}
    </AdminShell>
  );
}
