'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiClientError, errorKey, formatPrice, GOVERNORATES, type DeliveryCompanyDto, type DeliveryCompanyMode, type MessageKey } from '@be3li/shared';
import { useAuth, useI18n } from '@be3li/web-kit';
import { AdminShell } from '../AdminShell';

const EMPTY = { name: '', contactPhone: '', dispatcherPhone: '', mode: 'app' as DeliveryCompanyMode, governorates: [] as string[], autoAssign: false, autoSameDay: false, webhookUrl: '' };

/** Contracted delivery companies: open one, see its numbers, settle its account. */
export default function CompaniesPage() {
  const { status, api } = useAuth();
  const { t, locale } = useI18n();
  const [companies, setCompanies] = useState<DeliveryCompanyDto[] | null>(null);
  const [adding, setAdding] = useState(false);
  /** The company being edited, or null while adding a new one. */
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [apiKey, setApiKey] = useState<{ name: string; key: string } | null>(null);
  const [currency, setCurrency] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);

  const fail = (e: unknown) => setError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');
  const load = useCallback(async () => {
    try {
      setCompanies(await api.admin.listCompanies());
    } catch (e) {
      fail(e);
    }
  }, [api]);
  useEffect(() => {
    if (status !== 'signedIn') return;
    void load();
    void api.settings().then((s) => setCurrency(s.currency)).catch(() => undefined);
  }, [status, api, load]);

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

  const save = () =>
    act(async () => {
      if (editing) {
        // The way a company works and its dispatcher are fixed when it is opened.
        await api.admin.updateCompany(editing, { name: form.name, contactPhone: form.contactPhone, governorates: form.governorates, autoAssign: form.autoAssign, autoSameDay: form.autoSameDay, webhookUrl: form.webhookUrl });
      } else {
        const created = await api.admin.createCompany({ ...form, webhookUrl: form.webhookUrl || undefined });
        if (created.apiKey) setApiKey({ name: created.name, key: created.apiKey });
      }
      close();
    });
  const close = () => {
    setAdding(false);
    setEditing(null);
    setForm(EMPTY);
  };
  const edit = (c: DeliveryCompanyDto) => {
    setEditing(c.id);
    setForm({ name: c.name, contactPhone: c.contactPhone, dispatcherPhone: c.dispatcherPhone ?? '', mode: c.mode, governorates: c.governorates, autoAssign: c.autoAssign, autoSameDay: c.autoSameDay, webhookUrl: c.webhookUrl ?? '' });
    setAdding(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const toggleGov = (id: string) => setForm((f) => ({ ...f, governorates: f.governorates.includes(id) ? f.governorates.filter((g) => g !== id) : [...f.governorates, id] }));
  const money = (v: string) => formatPrice(v, currency, locale);
  const gov = (id: string) => { const g = GOVERNORATES.find((x) => x.id === id); return g ? (locale === 'ar' ? g.ar : g.en) : id; };

  return (
    <AdminShell>
      <div className="pager">
        <h1>{t('admin.companies')}</h1>
        <button type="button" className="btn btn-small btn-brand" data-testid="add-company" onClick={() => (adding ? close() : setAdding(true))}>{t(adding ? 'admin.cancel' : 'admin.addCompany')}</button>
      </div>
      <p className="muted">{t('admin.companiesNote')}</p>
      {error ? <div role="alert" className="notice notice-error">{t(error)}</div> : null}
      {apiKey ? (
        <div className="notice notice-success" data-testid="api-key">
          <strong>{apiKey.name}</strong> — {t('admin.apiKeyOnce')}
          <code className="ltr" style={{ display: 'block', marginTop: 6, userSelect: 'all', wordBreak: 'break-all' }}>{apiKey.key}</code>
        </div>
      ) : null}

      {adding ? (
        <div className="cat-form stack" data-testid="company-form">
          {editing ? <h2>{t('admin.editCompany')}</h2> : null}
          <div className="form-grid">
            <div className="field"><label htmlFor="c-name">{t('admin.companyName')}</label><input id="c-name" className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div className="field"><label htmlFor="c-phone">{t('admin.companyPhone')}</label><input id="c-phone" className="input ltr" inputMode="tel" value={form.contactPhone} onChange={(e) => setForm({ ...form, contactPhone: e.target.value })} /></div>
            <div className="field"><label htmlFor="c-dispatcher">{t('admin.dispatcherPhone')}</label><input id="c-dispatcher" className="input ltr" inputMode="tel" disabled={!!editing} value={form.dispatcherPhone} onChange={(e) => setForm({ ...form, dispatcherPhone: e.target.value })} /></div>
            <div className="field">
              <label htmlFor="c-mode">{t('admin.companyMode')}</label>
              <select id="c-mode" className="input" disabled={!!editing} value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value as DeliveryCompanyMode })}>
                <option value="app">{t('admin.modeApp')}</option>
                <option value="api">{t('admin.modeApi')}</option>
              </select>
            </div>
            {form.mode === 'api' ? (
              <div className="field"><label htmlFor="c-hook">{t('admin.webhookUrl')}</label><input id="c-hook" className="input ltr" value={form.webhookUrl} onChange={(e) => setForm({ ...form, webhookUrl: e.target.value })} /></div>
            ) : null}
          </div>
          <div className="field">
            <span>{t('admin.companyGovernorates')}</span>
            <div className="row" style={{ flexWrap: 'wrap' }}>
              {GOVERNORATES.map((g) => (
                <label key={g.id} className="check"><input type="checkbox" checked={form.governorates.includes(g.id)} onChange={() => toggleGov(g.id)} />{locale === 'ar' ? g.ar : g.en}</label>
              ))}
            </div>
          </div>
          <label className="check"><input type="checkbox" checked={form.autoAssign} disabled={form.governorates.length === 0} onChange={(e) => setForm({ ...form, autoAssign: e.target.checked })} />{t('admin.companyAuto')}</label>
          <label className="check"><input type="checkbox" checked={form.autoSameDay} disabled={form.governorates.length === 0} onChange={(e) => setForm({ ...form, autoSameDay: e.target.checked })} />{t('admin.companyAutoSameDay')}</label>
          <button type="button" className="btn btn-ink" data-testid="save-company" style={{ alignSelf: 'flex-start' }} disabled={busy || form.name.trim().length < 2 || !form.contactPhone || !form.dispatcherPhone} onClick={save}>{busy ? t('common.loading') : t('admin.saveCompany')}</button>
        </div>
      ) : null}

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{t('admin.companyName')}</th>
              <th>{t('admin.companyMode')}</th>
              <th>{t('admin.companyGovernorates')}</th>
              <th>{t('company.statement')}</th>
              <th>{t('admin.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {companies?.map((c) => (
              <tr key={c.id} data-testid="company-row">
                <td>
                  <strong>{c.name}</strong>
                  <span className="ltr hint" style={{ display: 'block' }}>{c.contactPhone}</span>
                  <span className="hint" style={{ display: 'block' }}>{t('role.dispatcher')}: <span className="ltr">{c.dispatcherPhone ?? '—'}</span></span>
                  {c.isActive ? null : <span className="badge badge-danger">{t('common.disabled')}</span>}
                </td>
                <td>
                  <span className={`badge ${c.mode === 'app' ? 'badge-brand' : 'badge-ink'}`}>{t(c.mode === 'app' ? 'admin.modeApp' : 'admin.modeApi')}</span>
                  {c.mode === 'app' ? <span className="hint" style={{ display: 'block' }}>{t('admin.companyDrivers', { count: c.drivers })}</span> : null}
                </td>
                <td>
                  {c.governorates.length > 0 ? c.governorates.map(gov).join('، ') : '—'}
                  {c.autoAssign ? <span className="hint" style={{ display: 'block' }}>{t('speed.next_day')} — {t('admin.autoAssign')}</span> : null}
                  {c.autoSameDay ? <span className="badge badge-brand" style={{ marginTop: 4 }}>{t('admin.sameDayBadge')}</span> : null}
                </td>
                <td>
                  <span style={{ display: 'block' }}>{t('admin.companyOpen', { count: c.openTasks })} · {t('admin.companyDelivered', { count: c.delivered })}</span>
                  <span style={{ display: 'block' }}>{t('admin.companyDue', { amount: money(c.earningsDue) })}</span>
                  <span style={{ display: 'block' }}>{t('admin.companyCash', { amount: money(c.cashInHand) })}</span>
                </td>
                <td>
                  <span className="row" style={{ flexWrap: 'wrap' }}>
                    {Number(c.earningsDue) > 0 || Number(c.cashInHand) > 0 ? (
                      <button type="button" className="btn btn-small btn-ink" disabled={busy} onClick={() => window.confirm(`${t('admin.settleCompany')}: ${c.name}`) && act(() => api.admin.settleCompany(c.id))}>{t('admin.settleCompany')}</button>
                    ) : null}
                    {c.mode === 'api' ? (
                      <button type="button" className="btn btn-small btn-outline" disabled={busy} onClick={() => window.confirm(t('admin.newApiKey')) && act(async () => setApiKey({ name: c.name, key: (await api.admin.rotateCompanyKey(c.id)).apiKey }))}>{t('admin.newApiKey')}</button>
                    ) : null}
                    <button type="button" className="btn btn-small btn-outline" data-testid="edit-company" disabled={busy} onClick={() => edit(c)}>{t('admin.editCategory')}</button>
                    <button type="button" className="btn btn-small btn-outline" disabled={busy} onClick={() => act(() => api.admin.updateCompany(c.id, { isActive: !c.isActive }))}>{t(c.isActive ? 'admin.disable' : 'admin.enable')}</button>
                  </span>
                </td>
              </tr>
            ))}
            {companies && companies.length === 0 ? <tr><td colSpan={5} className="muted">{t('admin.noCompanies')}</td></tr> : null}
          </tbody>
        </table>
      </div>
    </AdminShell>
  );
}
