'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiClientError, errorKey, formatPrice, type AdminCourier, type MessageKey, type UploadRef } from '@be3li/shared';
import { useAuth, useI18n } from '@be3li/web-kit';
import { AdminShell } from '../AdminShell';

const EMPTY = { phone: '', name: '', companyName: '', vehicleType: '', vehiclePlate: '' };

/** Courier accounts: opened here after checking the ID and the vehicle licence. */
export default function CouriersPage() {
  const { status, api } = useAuth();
  const { t, locale } = useI18n();
  const [couriers, setCouriers] = useState<AdminCourier[] | null>(null);
  const [currency, setCurrency] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [idDoc, setIdDoc] = useState<UploadRef | null>(null);
  const [licenseDoc, setLicenseDoc] = useState<UploadRef | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const [created, setCreated] = useState(false);

  const toError = (e: unknown): MessageKey => (e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');

  const load = useCallback(async () => {
    try {
      setCouriers(await api.admin.listCouriers());
    } catch (e) {
      setError(toError(e));
    }
  }, [api]);

  useEffect(() => {
    if (status !== 'signedIn') return;
    void load();
    void api.settings().then((s) => setCurrency(s.currency)).catch(() => undefined);
  }, [status, api, load]);

  async function upload(file: File | undefined, set: (ref: UploadRef | null) => void) {
    if (!file) return;
    setError(null);
    try {
      set(await api.uploadDocument(file));
    } catch (e) {
      set(null);
      setError(toError(e));
    }
  }

  async function create(event: FormEvent) {
    event.preventDefault();
    if (!idDoc || !licenseDoc) return;
    setBusy(true);
    setError(null);
    try {
      await api.admin.createCourier({ ...form, companyName: form.companyName.trim() || undefined, idDocumentId: idDoc.id, licenseDocumentId: licenseDoc.id });
      setForm(EMPTY);
      setIdDoc(null);
      setLicenseDoc(null);
      setAdding(false);
      setCreated(true);
      await load();
    } catch (e) {
      setError(toError(e));
    } finally {
      setBusy(false);
    }
  }

  async function act(action: () => Promise<unknown>) {
    try {
      await action();
      setError(null);
    } catch (e) {
      setError(toError(e));
    }
    await load();
  }

  const field = (key: keyof typeof EMPTY, label: MessageKey, extra: { required?: boolean; ltr?: boolean } = { required: true }) => (
    <div className="field">
      <label htmlFor={key}>{t(label)}</label>
      <input id={key} className={`input${extra.ltr ? ' ltr' : ''}`} style={extra.ltr ? { textAlign: 'start' } : undefined} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} required={extra.required} />
    </div>
  );
  const time = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-u-nu-latn' : 'en', { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <AdminShell>
      <div className="pager">
        <h1>{t('admin.couriers')}</h1>
        <button type="button" className="btn btn-small btn-brand" onClick={() => { setAdding(!adding); setCreated(false); }}>
          {t(adding ? 'admin.cancel' : 'admin.addCourier')}
        </button>
      </div>

      {error ? <div role="alert" className="notice notice-error">{t(error)}</div> : null}
      {created ? <div role="status" className="notice notice-success">{t('admin.courierCreated')}</div> : null}

      {adding ? (
        <form className="cat-form stack" onSubmit={create}>
          <h2>{t('admin.addCourier')}</h2>
          <div className="form-grid">
            {field('name', 'account.name')}
            {field('phone', 'account.phone', { required: true, ltr: true })}
            {field('vehicleType', 'admin.vehicleType')}
            {field('vehiclePlate', 'admin.vehiclePlate', { required: true, ltr: true })}
            {field('companyName', 'admin.courierCompany', { required: false })}
          </div>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="idDoc">{t('admin.courierId')}</label>
              <input id="idDoc" className="input file-input" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => upload(e.target.files?.[0], setIdDoc)} />
              {idDoc ? <span className="hint" data-testid="idDoc-ready" style={{ color: 'var(--color-used-text)' }}>{t('seller.fileReady')}</span> : null}
            </div>
            <div className="field">
              <label htmlFor="licenseDoc">{t('admin.courierLicense')}</label>
              <input id="licenseDoc" className="input file-input" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => upload(e.target.files?.[0], setLicenseDoc)} />
              {licenseDoc ? <span className="hint" data-testid="licenseDoc-ready" style={{ color: 'var(--color-used-text)' }}>{t('seller.fileReady')}</span> : null}
            </div>
          </div>
          <button className="btn btn-ink" style={{ alignSelf: 'flex-start' }} disabled={busy || !idDoc || !licenseDoc}>
            {busy ? t('common.loading') : t('admin.saveCourier')}
          </button>
        </form>
      ) : null}

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{t('account.name')}</th>
              <th>{t('account.phone')}</th>
              <th>{t('admin.vehicleType')}</th>
              <th>{t('admin.status')}</th>
              <th>{t('admin.lastLocation')}</th>
              <th>{t('admin.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {couriers?.map((c) => (
              <tr key={c.id}>
                <td>
                  {c.name}
                  <span className="hint" style={{ display: 'block' }}>{c.companyName ?? t('admin.independent')}</span>
                </td>
                <td><span className="ltr">{c.phone}</span></td>
                <td>
                  {c.vehicleType} <span className="ltr muted">{c.vehiclePlate}</span>
                </td>
                <td>
                  {!c.isActive ? (
                    <span className="badge badge-danger">{t('common.disabled')}</span>
                  ) : (
                    <span className={`badge ${c.isAvailable ? 'badge-used' : 'badge-muted'}`}>{t(c.isAvailable ? 'admin.onShift' : 'admin.offShift')}</span>
                  )}
                  <span className="hint" style={{ display: 'block' }}>{t('admin.activeTasks', { count: c.activeTasks })}</span>
                  <span className="hint" style={{ display: 'block' }}>{t('admin.cashInHand', { amount: formatPrice(c.cashInHand, currency, locale) })}</span>
                </td>
                <td>
                  {c.location ? (
                    <>
                      <a className="btn btn-link" href={`https://www.openstreetmap.org/?mlat=${c.location.lat}&mlon=${c.location.lng}#map=16/${c.location.lat}/${c.location.lng}`} target="_blank" rel="noreferrer">
                        {t('admin.openMap')}
                      </a>
                      <span className="hint" style={{ display: 'block' }}>{time.format(new Date(c.location.at))}</span>
                    </>
                  ) : (
                    '—'
                  )}
                </td>
                <td>
                  <span className="row" style={{ flexWrap: 'wrap' }}>
                    {Number(c.cashInHand) > 0 ? (
                      <button type="button" className="btn btn-small btn-ink" onClick={() => act(() => api.admin.settleCourier(c.id))}>
                        {t('admin.settleCash')}
                      </button>
                    ) : null}
                    <button type="button" className="btn btn-small btn-outline" onClick={() => act(() => api.admin.updateUser(c.id, { isActive: !c.isActive }))}>
                      {t(c.isActive ? 'admin.disable' : 'admin.enable')}
                    </button>
                  </span>
                </td>
              </tr>
            ))}
            {couriers && couriers.length === 0 ? (
              <tr><td colSpan={6} className="muted">{t('admin.noCouriers')}</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </AdminShell>
  );
}
