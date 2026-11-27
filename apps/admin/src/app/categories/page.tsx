'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiClientError, errorKey, type Category, type CategoryInput, type CategoryNode, type MessageKey } from '@be3li/shared';
import { useAuth, useI18n } from '@be3li/web-kit';
import { AdminShell } from '../AdminShell';
import { CategoryForm } from './CategoryForm';

type Editing = { category: Category | null; parent: Category | null } | null;

export default function CategoriesPage() {
  const { status, api } = useAuth();
  const { t, locale } = useI18n();
  const [tree, setTree] = useState<CategoryNode[] | null>(null);
  const [editing, setEditing] = useState<Editing>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ key: MessageKey; detail?: string } | null>(null);

  const fail = (e: unknown) =>
    setError(
      e instanceof ApiClientError
        ? // For a rejected category the server says exactly what is wrong.
          { key: errorKey(e.code), detail: e.code === 'category_invalid' ? e.message : undefined }
        : { key: 'error.internal_error' },
    );

  const load = useCallback(async () => {
    try {
      setTree(await api.admin.listCategories());
    } catch (e) {
      fail(e);
    }
  }, [api]);

  useEffect(() => {
    if (status === 'signedIn') void load();
  }, [status, load]);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      setEditing(null);
      await load();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  const save = (input: CategoryInput) =>
    run(() => (editing?.category ? api.admin.updateCategory(editing.category.id, input) : api.admin.createCategory(input)));

  const name = (c: Category) => (locale === 'ar' ? c.nameAr : c.nameEn);

  const row = (c: Category, parent: CategoryNode | null) => (
    <div key={c.id} className={`cat-row ${parent ? 'sub' : 'main'}`}>
      <span className="row">
        {name(c)}
        <span className="muted ltr" style={{ fontWeight: 400, fontSize: '0.85rem' }}>{c.slug}</span>
        {c.isRealEstate && !parent ? <span className="badge badge-muted">{t('admin.realEstate')}</span> : null}
        {c.isActive ? null : <span className="badge badge-danger">{t('admin.hidden')}</span>}
        {c.attributesSchema.length > 0 ? (
          <span className="badge badge-delivery">{t('admin.fieldsCount', { count: c.attributesSchema.length })}</span>
        ) : null}
      </span>
      <span className="row">
        {parent ? null : (
          <button type="button" className="btn btn-small btn-outline" onClick={() => setEditing({ category: null, parent: c })}>
            {t('admin.addSubcategory')}
          </button>
        )}
        <button type="button" className="btn btn-small btn-outline" onClick={() => setEditing({ category: c, parent })}>
          {t('admin.editCategory')}
        </button>
        <button
          type="button"
          className="btn btn-small btn-outline"
          disabled={busy}
          onClick={() => {
            if (window.confirm(`${t('admin.deleteCategory')}: ${name(c)}`)) void run(() => api.admin.deleteCategory(c.id));
          }}
        >
          {t('admin.deleteCategory')}
        </button>
      </span>
    </div>
  );

  return (
    <AdminShell>
      <div className="pager">
        <h1>{t('admin.categories')}</h1>
        <button type="button" className="btn btn-small btn-brand" onClick={() => setEditing({ category: null, parent: null })}>
          {t('admin.addCategory')}
        </button>
      </div>
      <p className="notice notice-info">{t('admin.noFoodNote')}</p>

      {error ? (
        <div role="alert" className="notice notice-error">
          {t(error.key)}
          {error.detail ? <span className="ltr" style={{ display: 'block' }}>{error.detail}</span> : null}
        </div>
      ) : null}

      {editing ? (
        <CategoryForm
          key={editing.category?.id ?? `new-${editing.parent?.id ?? 'root'}`}
          category={editing.category}
          parent={editing.parent}
          busy={busy}
          onSave={save}
          onCancel={() => setEditing(null)}
        />
      ) : null}

      {tree === null ? (
        <p className="muted">{t('common.loading')}</p>
      ) : (
        tree.map((main) => (
          <div key={main.id} className="cat">
            {row(main, null)}
            {main.children.map((child) => row(child, main))}
          </div>
        ))
      )}
    </AdminShell>
  );
}
