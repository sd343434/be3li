'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiClientError, errorKey, type AdminBanner, type BannerPlacement, type CategoryNode, type MessageKey, type UploadRef } from '@be3li/shared';
import { useAuth, useI18n } from '@be3li/web-kit';
import { AdminShell } from '../AdminShell';

const EMPTY = { placement: 'home' as BannerPlacement, categoryId: '', title: '', linkUrl: '', sortOrder: '0' };
const PLACE: Record<BannerPlacement, MessageKey> = { home: 'admin.placementHome', auctions: 'admin.placementAuctions', category: 'admin.placementCategory' };

/** Ad banners: the admin team uploads a picture and says where it appears. */
export default function BannersPage() {
  const { status, api } = useAuth();
  const { t, locale } = useI18n();
  const [banners, setBanners] = useState<AdminBanner[] | null>(null);
  const [categories, setCategories] = useState<CategoryNode[]>([]);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [image, setImage] = useState<UploadRef | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);

  const fail = (e: unknown) => setError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');
  const load = useCallback(async () => {
    try {
      setBanners(await api.admin.listBanners());
    } catch (e) {
      fail(e);
    }
  }, [api]);
  useEffect(() => {
    if (status !== 'signedIn') return;
    void load();
    void api.categories().then(setCategories).catch(() => undefined);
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
      if (!image) return;
      await api.admin.createBanner({ placement: form.placement, categoryId: form.placement === 'category' ? form.categoryId : undefined, imageId: image.id, title: form.title, linkUrl: form.linkUrl, sortOrder: Number(form.sortOrder) || 0 });
      setAdding(false);
      setForm(EMPTY);
      setImage(null);
    });

  const name = (c: { nameAr: string; nameEn: string }) => (locale === 'ar' ? c.nameAr : c.nameEn);
  const options = categories.flatMap((c) => [{ id: c.id, label: name(c) }, ...c.children.map((child) => ({ id: child.id, label: `${name(c)} › ${name(child)}` }))]);

  return (
    <AdminShell>
      <div className="pager">
        <h1>{t('admin.banners')}</h1>
        <button type="button" className="btn btn-small btn-brand" data-testid="add-banner" onClick={() => setAdding(!adding)}>{t(adding ? 'admin.cancel' : 'admin.addBanner')}</button>
      </div>
      <p className="muted">{t('admin.bannersNote')}</p>
      {error ? <div role="alert" className="notice notice-error">{t(error)}</div> : null}

      {adding ? (
        <div className="cat-form stack">
          <div className="form-grid">
            <div className="field">
              <label htmlFor="b-image">{t('admin.bannerImage')}</label>
              <input id="b-image" className="input file-input" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => { const file = e.target.files?.[0]; if (file) void api.admin.uploadBanner(file).then(setImage).catch(fail); }} />
              {image ? <img data-testid="banner-preview" src={api.mediaUrl(image.id)} alt="" style={{ width: '100%', maxWidth: 420, aspectRatio: '3 / 1', objectFit: 'cover', borderRadius: 14, marginTop: 8 }} /> : null}
            </div>
            <div className="field">
              <label htmlFor="b-place">{t('admin.bannerPlacement')}</label>
              <select id="b-place" className="input" value={form.placement} onChange={(e) => setForm({ ...form, placement: e.target.value as BannerPlacement })}>
                {(Object.keys(PLACE) as BannerPlacement[]).map((p) => <option key={p} value={p}>{t(PLACE[p])}</option>)}
              </select>
              {form.placement === 'category' ? (
                <select aria-label={t('admin.placementCategory')} data-testid="b-category" className="input" style={{ marginTop: 8 }} value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
                  <option value="" />
                  {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                </select>
              ) : null}
            </div>
            <div className="field"><label htmlFor="b-title">{t('admin.bannerTitle')}</label><input id="b-title" className="input" value={form.title} maxLength={80} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
            <div className="field">
              <label htmlFor="b-link">{t('admin.bannerLink')}</label>
              <input id="b-link" className="input ltr" value={form.linkUrl} onChange={(e) => setForm({ ...form, linkUrl: e.target.value })} />
              <span className="hint">{t('admin.bannerLinkHint')}</span>
            </div>
            <div className="field"><label htmlFor="b-order">{t('admin.sortOrder')}</label><input id="b-order" className="input ltr" inputMode="numeric" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: e.target.value.replace(/[^0-9]/g, '') })} /></div>
          </div>
          <button type="button" className="btn btn-ink" data-testid="save-banner" style={{ alignSelf: 'flex-start' }} disabled={busy || !image || (form.placement === 'category' && !form.categoryId)} onClick={save}>{busy ? t('common.loading') : t('admin.saveBanner')}</button>
        </div>
      ) : null}

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{t('admin.bannerImage')}</th>
              <th>{t('admin.bannerPlacement')}</th>
              <th>{t('admin.bannerLink')}</th>
              <th>{t('admin.sortOrder')}</th>
              <th>{t('admin.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {banners?.map((b) => (
              <tr key={b.id} data-testid="banner-row">
                <td>
                  <img src={api.mediaUrl(b.imageId)} alt={b.title} style={{ width: 210, aspectRatio: '3 / 1', objectFit: 'cover', borderRadius: 12, display: 'block' }} />
                  {b.title ? <span className="hint">{b.title}</span> : null}
                </td>
                <td>
                  {t(PLACE[b.placement])}
                  {b.categoryNameAr ? <span className="hint" style={{ display: 'block' }}>{locale === 'ar' ? b.categoryNameAr : b.categoryNameEn}</span> : null}
                  {b.isActive ? null : <span className="badge badge-muted">{t('admin.hidden')}</span>}
                </td>
                <td><span className="ltr">{b.linkUrl || '—'}</span></td>
                <td>{b.sortOrder}</td>
                <td>
                  <span className="row" style={{ flexWrap: 'wrap' }}>
                    <button type="button" className="btn btn-small btn-outline" disabled={busy} onClick={() => act(() => api.admin.updateBanner(b.id, { isActive: !b.isActive }))}>{t(b.isActive ? 'admin.disable' : 'admin.enable')}</button>
                    <button type="button" className="btn btn-small btn-outline" disabled={busy} onClick={() => window.confirm(t('admin.deleteBanner')) && act(() => api.admin.removeBanner(b.id))}>{t('admin.deleteBanner')}</button>
                  </span>
                </td>
              </tr>
            ))}
            {banners && banners.length === 0 ? <tr><td colSpan={5} className="muted">{t('admin.noBanners')}</td></tr> : null}
          </tbody>
        </table>
      </div>
    </AdminShell>
  );
}
