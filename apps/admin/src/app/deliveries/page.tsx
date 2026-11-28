'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiClientError, errorKey, formatPrice, type AdminCourier, type DeliveryCompanyDto, type DeliveryStatus, type DeliveryTask, type MessageKey } from '@be3li/shared';
import { useAuth, useI18n } from '@be3li/web-kit';
import { AdminShell } from '../AdminShell';

const BADGE: Partial<Record<DeliveryStatus, string>> = { unassigned: 'badge-danger', delivered: 'badge-used', cancelled: 'badge-muted' };

/** Delivery tasks: who carries what, and manual assignment. */
export default function DeliveriesPage() {
  const { status, api } = useAuth();
  const { t, locale } = useI18n();
  const [filter, setFilter] = useState<'open' | ''>('open');
  const [tasks, setTasks] = useState<DeliveryTask[] | null>(null);
  const [couriers, setCouriers] = useState<AdminCourier[]>([]);
  const [companies, setCompanies] = useState<DeliveryCompanyDto[]>([]);
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [currency, setCurrency] = useState<string | null>(null);
  const [error, setError] = useState<MessageKey | null>(null);

  const load = useCallback(async () => {
    try {
      const [list, people, firms] = await Promise.all([api.admin.listDeliveries(filter || undefined), api.admin.listCouriers(), api.admin.listCompanies()]);
      setCompanies(firms);
      setTasks(list);
      setCouriers(people.filter((c) => c.isActive));
    } catch (e) {
      setError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');
    }
  }, [api, filter]);

  useEffect(() => {
    if (status !== 'signedIn') return;
    void load();
    void api.settings().then((s) => setCurrency(s.currency)).catch(() => undefined);
    // Couriers accept and move tasks from their phones: keep the board current.
    const timer = setInterval(load, 15_000);
    return () => clearInterval(timer);
  }, [status, api, load]);

  async function assign(task: DeliveryTask) {
    const courierId = choice[task.id];
    if (!courierId) return;
    try {
      // The choice is either one courier or a whole delivery company.
      if (courierId.startsWith('company:')) await api.admin.assignDeliveryToCompany(task.id, courierId.slice(8));
      else await api.admin.assignDelivery(task.id, courierId);
      setError(null);
    } catch (e) {
      setError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');
    }
    await load();
  }

  const money = (value: string) => formatPrice(value, currency, locale);

  return (
    <AdminShell>
      <div className="pager">
        <h1>{t('admin.deliveries')}</h1>
        {tasks ? <span className="muted ltr">{tasks.length}</span> : null}
      </div>
      <div className="tabs">
        {(['open', ''] as const).map((f) => (
          <button key={f || 'all'} type="button" className="btn btn-small btn-outline" aria-pressed={filter === f} onClick={() => { setTasks(null); setFilter(f); }}>
            {t(f === 'open' ? 'admin.openTasks' : 'admin.allTasks')}
          </button>
        ))}
      </div>

      {error ? <div role="alert" className="notice notice-error">{t(error)}</div> : null}

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>{t('admin.route')}</th>
              <th>{t('admin.cash')}</th>
              <th>{t('admin.status')}</th>
              <th>{t('delivery.courier')}</th>
            </tr>
          </thead>
          <tbody>
            {tasks?.map((task) => (
              <tr key={task.id}>
                <td>
                  <span className="ltr">{task.orderNumber}</span>
                  <span className={`badge ${task.speed === 'same_day' ? 'badge-brand' : 'badge-muted'}`} style={{ display: 'block', marginTop: 4 }}>{t(`speed.${task.speed}`)}</span>
                </td>
                <td style={{ whiteSpace: 'normal' }}>
                  <strong>{task.pickup.name}</strong> — {task.pickup.address}
                  <br />
                  <strong>{task.dropoff.name || task.dropoff.phone}</strong> — {task.dropoff.address}
                  <span className="hint" style={{ display: 'block' }}>{task.itemsSummary}{task.distanceKm !== null ? ` · ${task.distanceKm} km` : ''}</span>
                </td>
                <td>
                  {money(task.cashToCollect)}
                  <span className="hint" style={{ display: 'block' }}>{t('admin.courierEarning')}: {money(task.courierEarning)}</span>
                </td>
                <td><span className={`badge ${BADGE[task.status] ?? 'badge-delivery'}`}>{t(`dispatch.taskStatus.${task.status}`)}</span></td>
                <td>
                  {task.company ? <span className="badge badge-delivery" style={{ display: 'inline-block', marginBottom: 4 }}>{t('admin.withCompany', { name: task.company.name })}</span> : null}
                  {task.courier ? (
                    <span style={{ display: 'block' }}>{task.courier.name} <span className="ltr muted">{task.courier.phone}</span></span>
                  ) : null}
                  {task.status === 'unassigned' || task.status === 'offered' ? (
                    <span className="row" style={{ marginTop: task.courier ? 6 : 0 }}>
                      <select className="input" style={{ minHeight: 44, minWidth: 180 }} aria-label={t('admin.chooseCourier')} value={choice[task.id] ?? ''} onChange={(e) => setChoice({ ...choice, [task.id]: e.target.value })}>
                        <option value="">{t('admin.chooseCourier')}</option>
                        {companies.length > 0 ? (
                          <optgroup label={t('admin.companies')}>
                            {companies.filter((c) => c.isActive).map((c) => <option key={c.id} value={`company:${c.id}`}>{c.name}</option>)}
                          </optgroup>
                        ) : null}
                        <optgroup label={t('admin.couriers')}>
                          {couriers.filter((c) => c.isActive).map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}{c.companyName ? ` (${c.companyName})` : ''} — {t(c.isAvailable ? 'admin.onShift' : 'admin.offShift')}
                            </option>
                          ))}
                        </optgroup>
                      </select>
                      <button type="button" className="btn btn-small btn-ink" disabled={!choice[task.id]} onClick={() => assign(task)}>
                        {t('admin.assign')}
                      </button>
                    </span>
                  ) : null}
                </td>
              </tr>
            ))}
            {tasks && tasks.length === 0 ? (
              <tr><td colSpan={5} className="muted">{t('admin.noDeliveries')}</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </AdminShell>
  );
}
