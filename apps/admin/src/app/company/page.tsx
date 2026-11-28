'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiClientError, errorKey, formatPrice, type AdminCourier, DRIVER_KINDS, type DeliveryCompanyDto, type DeliveryTask, type DriverKind, type MessageKey, type UploadRef } from '@be3li/shared';
import { useAuth, useI18n } from '@be3li/web-kit';
import { AdminShell } from '../AdminShell';

const EMPTY = { phone: '', name: '', vehicleType: '', vehiclePlate: '' };

/** The status in the dispatcher's words; on a two-leg task it names the driver whose leg it is. */
function statusKey(task: DeliveryTask): MessageKey {
  const staged = task.stage && ['unassigned', 'offered', 'accepted', 'picked_up'].includes(task.status) && !(task.stage === 'delivery' && task.status === 'picked_up');
  return (staged ? `dispatch.${task.stage}.${task.status}` : `dispatch.taskStatus.${task.status}`) as MessageKey;
}

/** The delivery company's own page: its tasks to hand out, its drivers, and its statement. */
export default function CompanyPage() {
  const { status, api, user } = useAuth();
  const { t, locale } = useI18n();
  const [company, setCompany] = useState<DeliveryCompanyDto | null>(null);
  const [tasks, setTasks] = useState<DeliveryTask[] | null>(null);
  const [drivers, setDrivers] = useState<AdminCourier[]>([]);
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [kind, setKind] = useState<DriverKind>('both');
  const [warehouse, setWarehouse] = useState<string | null>(null);
  const [idDoc, setIdDoc] = useState<UploadRef | null>(null);
  const [licenseDoc, setLicenseDoc] = useState<UploadRef | null>(null);
  const [added, setAdded] = useState(false);
  const [currency, setCurrency] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);

  const fail = (e: unknown) => setError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');
  const load = useCallback(async () => {
    try {
      const [mine, open, people] = await Promise.all([api.company.get(), api.company.deliveries('open'), api.company.couriers()]);
      setCompany(mine);
      setTasks(open);
      setDrivers(people);
    } catch (e) {
      fail(e);
    }
  }, [api]);

  useEffect(() => {
    if (status !== 'signedIn' || user?.role !== 'dispatcher') return;
    void load();
    void api.settings().then((s) => setCurrency(s.currency)).catch(() => undefined);
    // Drivers move tasks along from their phones: keep the board current.
    const timer = setInterval(load, 15_000);
    return () => clearInterval(timer);
  }, [status, user, api, load]);

  async function act(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      await load();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  const addDriver = () =>
    act(async () => {
      if (!idDoc || !licenseDoc) return;
      await api.company.addCourier({ ...form, driverKind: kind, idDocumentId: idDoc.id, licenseDocumentId: licenseDoc.id });
      setAdding(false);
      setForm(EMPTY);
      setIdDoc(null);
      setLicenseDoc(null);
      setAdded(true);
    });
  const upload = (file: File | undefined, set: (ref: UploadRef) => void) => file && void api.uploadDocument(file).then(set).catch(fail);
  const money = (v: string) => formatPrice(v, currency, locale);
  const field = (key: keyof typeof EMPTY, label: MessageKey, ltr = false) => (
    <div className="field">
      <label htmlFor={`d-${key}`}>{t(label)}</label>
      <input id={`d-${key}`} className={`input${ltr ? ' ltr' : ''}`} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    </div>
  );
  const appMode = company?.mode === 'app';

  return (
    <AdminShell>
      <h1 data-testid="company-name">{company?.name ?? t('company.title')}</h1>
      {error ? <div role="alert" className="notice notice-error">{t(error)}</div> : null}
      {company && !appMode ? <p className="notice notice-info">{t('company.apiMode')}</p> : null}
      {appMode ? <p className="notice notice-info">{t('company.legs')}</p> : null}

      {company ? (
        <div className="row" data-testid="statement" style={{ flexWrap: 'wrap', gap: 12 }}>
          {[
            [t('admin.companyOpen', { count: company.openTasks }), ''],
            [t('admin.companyDelivered', { count: company.delivered }), ''],
            [t('admin.companyDue', { amount: money(company.earningsDue) }), ''],
            [t('admin.companyCash', { amount: money(company.cashInHand) }), ''],
          ].map(([text]) => (
            <span key={text} className="card" style={{ padding: '14px 18px', fontWeight: 600 }}>{text}</span>
          ))}
        </div>
      ) : null}

      {company && appMode ? (
        <div className="field" style={{ maxWidth: 620 }}>
          <label htmlFor="warehouse">{t('company.warehouse')}</label>
          <span className="row">
            <input id="warehouse" data-testid="warehouse" className="input" style={{ flex: 1 }} value={warehouse ?? company.warehouseAddress ?? ''} onChange={(e) => setWarehouse(e.target.value)} />
            <button type="button" className="btn btn-small btn-ink" data-testid="save-warehouse" disabled={busy || warehouse === null || warehouse === (company.warehouseAddress ?? '')} onClick={() => act(async () => { await api.company.setWarehouse(warehouse ?? ''); setWarehouse(null); })}>{t('company.save')}</button>
          </span>
          <span className="hint">{t('company.warehouseHint')}</span>
        </div>
      ) : null}

      <h2>{t('company.tasks')}</h2>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{t('admin.orders')}</th>
              <th>{t('admin.pickup')}</th>
              <th>{t('admin.dropoff')}</th>
              <th>{t('admin.status')}</th>
              <th>{t('company.assignDriver')}</th>
            </tr>
          </thead>
          <tbody>
            {tasks?.map((task) => (
              <tr key={task.id} data-testid="company-task">
                <td>
                  <strong>#{task.orderNumber}</strong>
                  <span className="hint" style={{ display: 'block' }}>{task.itemsSummary}</span>
                  <span className="hint" style={{ display: 'block' }}>{t('courier.collect')}: {money(task.cashToCollect)} · {t('admin.courierEarning')}: {money(task.courierEarning)}</span>
                </td>
                <td>{task.pickup.name}<span className="hint" style={{ display: 'block' }}>{task.pickup.address}</span></td>
                <td>{task.dropoff.name}<span className="hint" style={{ display: 'block' }}>{task.dropoff.address}</span></td>
                <td><span className={`badge ${task.status === 'at_warehouse' ? 'badge-used' : 'badge-delivery'}`} data-testid="task-status">{t(statusKey(task))}</span></td>
                <td>
                  {task.courier ? <span style={{ display: 'block' }}>{task.courier.name} <span className="ltr muted">{task.courier.phone}</span></span> : null}
                  {appMode && task.stage === 'pickup' && task.status === 'picked_up' ? (
                    <button type="button" className="btn btn-small btn-brand" data-testid="receive" style={{ marginTop: 6 }} disabled={busy} onClick={() => act(() => api.company.receive(task.id))}>{t('company.receive')}</button>
                  ) : null}
                  {appMode && (task.status === 'unassigned' || task.status === 'offered' || task.status === 'at_warehouse') ? (
                    <span className="row" style={{ marginTop: task.courier ? 6 : 0 }}>
                      <select className="input" data-testid="choose-driver" style={{ minHeight: 44, minWidth: 170 }} aria-label={t('company.chooseDriver')} value={choice[task.id] ?? ''} onChange={(e) => setChoice({ ...choice, [task.id]: e.target.value })}>
                        <option value="">{t(task.stage === 'pickup' ? 'company.choosePickupDriver' : task.stage === 'delivery' ? 'company.chooseDeliveryDriver' : 'company.chooseDriver')}</option>
                        {drivers.filter((d) => d.isActive && (!task.stage || d.driverKind === 'both' || d.driverKind === task.stage)).map((d) => <option key={d.id} value={d.id}>{d.name} — {t(d.isAvailable ? 'admin.onShift' : 'admin.offShift')}</option>)}
                      </select>
                      <button type="button" className="btn btn-small btn-ink" data-testid="assign-driver" disabled={busy || !choice[task.id]} onClick={() => act(async () => { await api.company.assign(task.id, choice[task.id]); setChoice((c) => ({ ...c, [task.id]: '' })); })}>{t('admin.assign')}</button>
                    </span>
                  ) : null}
                </td>
              </tr>
            ))}
            {tasks && tasks.length === 0 ? <tr><td colSpan={5} className="muted">{t('company.noTasks')}</td></tr> : null}
          </tbody>
        </table>
      </div>

      {appMode ? (
        <>
          <div className="pager">
            <h2>{t('company.drivers')}</h2>
            <button type="button" className="btn btn-small btn-brand" data-testid="add-driver" onClick={() => { setAdding(!adding); setAdded(false); }}>{t(adding ? 'admin.cancel' : 'company.addDriver')}</button>
          </div>
          {added ? <div role="status" className="notice notice-success">{t('company.driverAdded')}</div> : null}
          {adding ? (
            <div className="cat-form stack">
              <div className="form-grid">
                {field('name', 'account.name')}
                {field('phone', 'account.phone', true)}
                {field('vehicleType', 'admin.vehicleType')}
                {field('vehiclePlate', 'admin.vehiclePlate', true)}
                <div className="field">
                  <label htmlFor="d-kind">{t('company.driverKind')}</label>
                  <select id="d-kind" className="input" value={kind} onChange={(e) => setKind(e.target.value as DriverKind)}>
                    {DRIVER_KINDS.map((k) => <option key={k} value={k}>{t(`company.kind.${k}`)}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="d-id">{t('admin.courierId')}</label>
                  <input id="d-id" className="input file-input" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => upload(e.target.files?.[0], setIdDoc)} />
                  {idDoc ? <span className="hint" style={{ color: 'var(--color-used-text)' }}>{t('seller.fileReady')}</span> : null}
                </div>
                <div className="field">
                  <label htmlFor="d-license">{t('admin.courierLicense')}</label>
                  <input id="d-license" className="input file-input" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => upload(e.target.files?.[0], setLicenseDoc)} />
                  {licenseDoc ? <span className="hint" style={{ color: 'var(--color-used-text)' }}>{t('seller.fileReady')}</span> : null}
                </div>
              </div>
              <button type="button" className="btn btn-ink" data-testid="save-driver" style={{ alignSelf: 'flex-start' }} disabled={busy || !idDoc || !licenseDoc || !form.name || !form.phone || !form.vehicleType || !form.vehiclePlate} onClick={addDriver}>{busy ? t('common.loading') : t('company.addDriver')}</button>
            </div>
          ) : null}
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t('account.name')}</th>
                  <th>{t('account.phone')}</th>
                  <th>{t('admin.vehicleType')}</th>
                  <th>{t('company.driverKind')}</th>
                  <th>{t('admin.status')}</th>
                  <th>{t('company.statement')}</th>
                </tr>
              </thead>
              <tbody>
                {drivers.map((d) => (
                  <tr key={d.id} data-testid="driver-row">
                    <td>{d.name}</td>
                    <td><span className="ltr">{d.phone}</span></td>
                    <td>{d.vehicleType} <span className="ltr muted">{d.vehiclePlate}</span></td>
                    <td>
                      <select className="input" data-testid="driver-kind" style={{ minHeight: 40, minWidth: 130 }} aria-label={t('company.driverKind')} value={d.driverKind} disabled={busy} onChange={(e) => act(() => api.company.setDriverKind(d.id, e.target.value as DriverKind))}>
                        {DRIVER_KINDS.map((k) => <option key={k} value={k}>{t(`company.kind.${k}`)}</option>)}
                      </select>
                    </td>
                    <td>
                      {!d.isActive ? <span className="badge badge-muted">{t('company.pendingApproval')}</span> : <span className={`badge ${d.isAvailable ? 'badge-used' : 'badge-muted'}`}>{t(d.isAvailable ? 'admin.onShift' : 'admin.offShift')}</span>}
                    </td>
                    <td>
                      <span style={{ display: 'block' }}>{t('admin.activeTasks', { count: d.activeTasks })}</span>
                      <span className="hint" style={{ display: 'block' }}>{t('admin.cashInHand', { amount: money(d.cashInHand) })}</span>
                    </td>
                  </tr>
                ))}
                {drivers.length === 0 ? <tr><td colSpan={6} className="muted">{t('company.noDrivers')}</td></tr> : null}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </AdminShell>
  );
}
