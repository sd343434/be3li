'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiClientError, errorKey, type IntegrationKind, type IntegrationTestResult, type IntegrationsView, type MessageKey } from '@be3li/shared';
import { useAuth, useI18n } from '@be3li/web-kit';
import { AdminShell } from '../AdminShell';

const SMS = { enabled: false, url: '', method: 'GET' as 'GET' | 'POST', bodyType: 'json' as 'json' | 'form', body: '', sender: '', headerName: '', headerValue: '' };
const PUSH = { enabled: false, serviceAccount: '' };
const STORAGE = { enabled: false, endpoint: '', region: '', bucket: '', accessKeyId: '', secretAccessKey: '' };

/** «الربط والخدمات»: connect the SMS provider, Firebase push and the file bucket without touching the server. */
export default function IntegrationsPage() {
  const { status, api } = useAuth();
  const { t } = useI18n();
  const [view, setView] = useState<IntegrationsView | null>(null);
  const [sms, setSms] = useState(SMS);
  const [push, setPush] = useState(PUSH);
  const [storage, setStorage] = useState(STORAGE);
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [saved, setSaved] = useState<IntegrationKind | null>(null);
  const [errors, setErrors] = useState<Partial<Record<IntegrationKind, MessageKey>>>({});
  const [results, setResults] = useState<Partial<Record<IntegrationKind, IntegrationTestResult>>>({});

  // Secrets never come back: their fields start empty, and empty means "keep".
  const fill = useCallback((v: IntegrationsView) => {
    setView(v);
    const { hasHeaderValue: _h, ...smsRest } = v.sms;
    const { hasSecretAccessKey: _s, ...storageRest } = v.storage;
    setSms({ ...smsRest, headerValue: '' });
    setPush({ enabled: v.push.enabled, serviceAccount: '' });
    setStorage({ ...storageRest, secretAccessKey: '' });
  }, []);

  useEffect(() => {
    if (status !== 'signedIn') return;
    void api.admin.integrations().then(fill).catch(() => undefined);
  }, [status, api, fill]);

  const fail = (kind: IntegrationKind, e: unknown) => setErrors((all) => ({ ...all, [kind]: e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error' }));
  async function save(kind: IntegrationKind, input: typeof SMS | typeof PUSH | typeof STORAGE) {
    setBusy(`save-${kind}`);
    setSaved(null);
    setErrors((all) => ({ ...all, [kind]: undefined }));
    try {
      fill(await api.admin.saveIntegration(kind, input));
      setSaved(kind);
    } catch (e) {
      fail(kind, e);
    } finally {
      setBusy(null);
    }
  }
  async function test(kind: IntegrationKind) {
    setBusy(`test-${kind}`);
    setErrors((all) => ({ ...all, [kind]: undefined }));
    setResults((all) => ({ ...all, [kind]: undefined }));
    try {
      const result = await api.admin.testIntegration(kind, kind === 'sms' ? { phone } : {});
      setResults((all) => ({ ...all, [kind]: result }));
    } catch (e) {
      fail(kind, e);
    } finally {
      setBusy(null);
    }
  }

  const text = <T extends Record<string, unknown>>(state: T, set: (next: T) => void, key: keyof T & string, label: MessageKey, options: { ltr?: boolean; secret?: boolean; stored?: boolean } = {}) => (
    <div className="field">
      <label htmlFor={`i-${key}`}>{t(label)}</label>
      <input
        id={`i-${key}`}
        data-testid={`i-${key}`}
        className={`input${options.ltr ? ' ltr' : ''}`}
        type={options.secret ? 'password' : 'text'}
        autoComplete="off"
        placeholder={options.stored ? t('integ.secretStored') : ''}
        value={String(state[key] ?? '')}
        onChange={(e) => set({ ...state, [key]: e.target.value })}
      />
    </div>
  );
  const head = (kind: IntegrationKind, title: MessageKey, on: boolean) => (
    <div className="pager">
      <h2 style={{ margin: 0 }}>{t(title)}</h2>
      <span className={`badge ${on ? 'badge-used' : 'badge-muted'}`} data-testid={`state-${kind}`}>{t(on ? 'integ.enabled' : 'integ.disabled')}</span>
    </div>
  );
  const foot = (kind: IntegrationKind, input: typeof SMS | typeof PUSH | typeof STORAGE, canTest: boolean) => (
    <>
      {errors[kind] ? <div role="alert" className="notice notice-error">{t(errors[kind]!)}</div> : null}
      {saved === kind ? <div role="status" className="notice notice-success">{t('integ.saved')}</div> : null}
      {results[kind] ? (
        <div role="status" data-testid={`result-${kind}`} className={`notice ${results[kind]!.ok ? 'notice-success' : 'notice-error'}`}>
          <strong>{t(results[kind]!.ok ? 'integ.testOk' : 'integ.testFail')}</strong>
          <span className="ltr" style={{ display: 'block', fontSize: 13, marginTop: 4, wordBreak: 'break-word' }}>{results[kind]!.detail}</span>
        </div>
      ) : null}
      <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-ink" data-testid={`save-${kind}`} disabled={busy !== null} onClick={() => save(kind, input)}>{busy === `save-${kind}` ? t('common.loading') : t('integ.save')}</button>
        <button type="button" className="btn btn-outline" data-testid={`test-${kind}`} disabled={busy !== null || !canTest} onClick={() => test(kind)}>{busy === `test-${kind}` ? t('common.loading') : t('integ.test')}</button>
      </div>
    </>
  );
  const enable = <T extends { enabled: boolean }>(kind: IntegrationKind, state: T, set: (next: T) => void) => (
    <label className="check">
      <input type="checkbox" data-testid={`enable-${kind}`} checked={state.enabled} onChange={(e) => set({ ...state, enabled: e.target.checked })} />
      {t('integ.enable')}
    </label>
  );

  return (
    <AdminShell>
      <h1>{t('admin.integrations')}</h1>
      <p className="muted">{t('integ.intro')}</p>
      {view ? (
        <div className="stack" style={{ gap: 28, maxWidth: 860 }}>
          <section className="card stack" data-testid="card-sms" style={{ padding: 22, gap: 14 }}>
            {head('sms', 'integ.sms.title', view.sms.enabled)}
            <span className="hint">{t('integ.sms.hint')}</span>
            {!view.sms.enabled ? <p className="notice notice-info">{t('integ.sms.off')}</p> : null}
            {enable('sms', sms, setSms)}
            {text(sms, setSms, 'url', 'integ.sms.url', { ltr: true })}
            <div className="form-grid">
              <div className="field">
                <label htmlFor="i-method">{t('integ.sms.method')}</label>
                <select id="i-method" className="input" value={sms.method} onChange={(e) => setSms({ ...sms, method: e.target.value as 'GET' | 'POST' })}>
                  <option value="GET">GET</option>
                  <option value="POST">POST</option>
                </select>
              </div>
              {text(sms, setSms, 'sender', 'integ.sms.sender', { ltr: true })}
              {sms.method === 'POST' ? (
                <div className="field">
                  <label htmlFor="i-bodyType">{t('integ.sms.bodyType')}</label>
                  <select id="i-bodyType" className="input" value={sms.bodyType} onChange={(e) => setSms({ ...sms, bodyType: e.target.value as 'json' | 'form' })}>
                    <option value="json">JSON</option>
                    <option value="form">Form</option>
                  </select>
                </div>
              ) : null}
            </div>
            {sms.method === 'POST' ? (
              <div className="field">
                <label htmlFor="i-body">{t('integ.sms.body')}</label>
                <textarea id="i-body" className="input ltr" rows={3} value={sms.body} onChange={(e) => setSms({ ...sms, body: e.target.value })} />
              </div>
            ) : null}
            <div className="form-grid">
              {text(sms, setSms, 'headerName', 'integ.sms.headerName', { ltr: true })}
              {text(sms, setSms, 'headerValue', 'integ.sms.headerValue', { ltr: true, secret: true, stored: view.sms.hasHeaderValue })}
            </div>
            <div className="field" style={{ maxWidth: 320 }}>
              <label htmlFor="i-phone">{t('integ.sms.testPhone')}</label>
              <input id="i-phone" data-testid="i-phone" className="input ltr" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            {foot('sms', sms, phone.trim().length > 5)}
          </section>

          <section className="card stack" data-testid="card-push" style={{ padding: 22, gap: 14 }}>
            {head('push', 'integ.push.title', view.push.enabled)}
            <span className="hint">{t('integ.push.hint')}</span>
            {enable('push', push, setPush)}
            <div className="field">
              <label htmlFor="i-serviceAccount">{t('integ.push.serviceAccount')}</label>
              <textarea id="i-serviceAccount" data-testid="i-serviceAccount" className="input ltr" rows={5} autoComplete="off" placeholder={view.push.hasServiceAccount ? t('integ.secretStored') : '{ "type": "service_account", … }'} value={push.serviceAccount} onChange={(e) => setPush({ ...push, serviceAccount: e.target.value })} />
            </div>
            {view.push.projectId ? <span data-testid="push-project">{t('integ.push.project', { name: view.push.projectId })}</span> : null}
            <span className="hint">{t('integ.push.devices', { count: view.push.devices })} · {t('integ.push.appNote')}</span>
            {foot('push', push, view.push.hasServiceAccount)}
          </section>

          <section className="card stack" data-testid="card-storage" style={{ padding: 22, gap: 14 }}>
            {head('storage', 'integ.storage.title', view.storage.enabled)}
            <span className="hint">{t('integ.storage.hint')}</span>
            {enable('storage', storage, setStorage)}
            <div className="form-grid">
              {text(storage, setStorage, 'endpoint', 'integ.storage.endpoint', { ltr: true })}
              {text(storage, setStorage, 'region', 'integ.storage.region', { ltr: true })}
              {text(storage, setStorage, 'bucket', 'integ.storage.bucket', { ltr: true })}
              {text(storage, setStorage, 'accessKeyId', 'integ.storage.accessKeyId', { ltr: true })}
              {text(storage, setStorage, 'secretAccessKey', 'integ.storage.secretAccessKey', { ltr: true, secret: true, stored: view.storage.hasSecretAccessKey })}
            </div>
            {foot('storage', storage, view.storage.hasSecretAccessKey)}
          </section>
        </div>
      ) : null}
    </AdminShell>
  );
}
