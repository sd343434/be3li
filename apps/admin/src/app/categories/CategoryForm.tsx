'use client';

import { useState, type FormEvent } from 'react';
import type { AttributeField, AttributeType, Category, CategoryInput } from '@be3li/shared';
import { useI18n } from '@be3li/web-kit';

/** A field while it is being edited: options are typed one per line. */
interface DraftField {
  key: string;
  labelAr: string;
  labelEn: string;
  type: AttributeType;
  required: boolean;
  unit: string;
  options: string;
}

const toDraft = (f: AttributeField): DraftField => ({
  key: f.key,
  labelAr: f.labelAr,
  labelEn: f.labelEn,
  type: f.type,
  required: !!f.required,
  unit: f.unit ?? '',
  options: (f.options ?? []).map((o) => `${o.value} | ${o.labelAr} | ${o.labelEn}`).join('\n'),
});

const fromDraft = (d: DraftField): AttributeField => ({
  key: d.key.trim(),
  labelAr: d.labelAr.trim(),
  labelEn: d.labelEn.trim(),
  type: d.type,
  ...(d.required ? { required: true } : {}),
  ...(d.type === 'number' && d.unit.trim() ? { unit: d.unit.trim() } : {}),
  ...(d.type === 'select'
    ? {
        options: d.options
          .split('\n')
          .map((line) => line.split('|').map((part) => part.trim()))
          .filter((parts) => parts[0])
          .map(([value, labelAr = '', labelEn = '']) => ({ value, labelAr, labelEn })),
      }
    : {}),
});

const EMPTY_FIELD: DraftField = { key: '', labelAr: '', labelEn: '', type: 'text', required: false, unit: '', options: '' };

export function CategoryForm({
  category,
  parent,
  busy,
  onSave,
  onCancel,
}: {
  /** The category being edited, or null for a new one. */
  category: Category | null;
  /** Set when adding or editing a sub-category. */
  parent: Category | null;
  busy: boolean;
  onSave(input: CategoryInput): void;
  onCancel(): void;
}) {
  const { t, locale } = useI18n();
  const [slug, setSlug] = useState(category?.slug ?? '');
  const [nameAr, setNameAr] = useState(category?.nameAr ?? '');
  const [nameEn, setNameEn] = useState(category?.nameEn ?? '');
  const [sortOrder, setSortOrder] = useState(String(category?.sortOrder ?? 0));
  const [isRealEstate, setIsRealEstate] = useState(category?.isRealEstate ?? false);
  const [isActive, setIsActive] = useState(category?.isActive ?? true);
  const [fields, setFields] = useState<DraftField[]>((category?.attributesSchema ?? []).map(toDraft));

  const setField = (index: number, patch: Partial<DraftField>) =>
    setFields((list) => list.map((f, i) => (i === index ? { ...f, ...patch } : f)));

  function submit(event: FormEvent) {
    event.preventDefault();
    onSave({
      parentId: parent?.id ?? null,
      slug: slug.trim(),
      nameAr: nameAr.trim(),
      nameEn: nameEn.trim(),
      sortOrder: Number(sortOrder) || 0,
      isActive,
      // A sub-category always follows its main category.
      ...(parent ? {} : { isRealEstate }),
      attributesSchema: fields.map(fromDraft),
    });
  }

  const parentName = parent ? (locale === 'ar' ? parent.nameAr : parent.nameEn) : null;

  return (
    <form className="cat-form stack" onSubmit={submit}>
      <h2>
        {category ? t('admin.editCategory') : t('admin.newCategory')}
        {parentName ? <span className="muted"> — {parentName}</span> : null}
      </h2>

      <div className="form-grid">
        <div className="field">
          <label htmlFor="nameAr">{t('admin.nameAr')}</label>
          <input id="nameAr" className="input" dir="rtl" value={nameAr} onChange={(e) => setNameAr(e.target.value)} required maxLength={60} />
        </div>
        <div className="field">
          <label htmlFor="nameEn">{t('admin.nameEn')}</label>
          <input id="nameEn" className="input ltr" value={nameEn} onChange={(e) => setNameEn(e.target.value)} required maxLength={60} />
        </div>
        <div className="field">
          <label htmlFor="slug">{t('admin.slug')}</label>
          <input id="slug" className="input ltr" value={slug} onChange={(e) => setSlug(e.target.value)} required pattern="[a-z0-9]+(-[a-z0-9]+)*" aria-describedby="slug-hint" />
          <span id="slug-hint" className="hint">{t('admin.slugHint')}</span>
        </div>
        <div className="field">
          <label htmlFor="sortOrder">{t('admin.sortOrder')}</label>
          <input id="sortOrder" className="input ltr" type="number" min={0} max={10000} value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} />
        </div>
      </div>

      <label className="check">
        <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
        {t('admin.isActive')}
      </label>
      {parent ? null : (
        <label className="check">
          <input type="checkbox" checked={isRealEstate} onChange={(e) => setIsRealEstate(e.target.checked)} />
          {t('admin.isRealEstate')}
        </label>
      )}

      <h3>{t('admin.fields')}</h3>
      {fields.map((f, i) => (
        <fieldset key={i} className="attr stack" style={{ border: 0, margin: 0 }}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor={`f-ar-${i}`}>{t('admin.nameAr')}</label>
              <input id={`f-ar-${i}`} className="input" dir="rtl" value={f.labelAr} onChange={(e) => setField(i, { labelAr: e.target.value })} required />
            </div>
            <div className="field">
              <label htmlFor={`f-en-${i}`}>{t('admin.nameEn')}</label>
              <input id={`f-en-${i}`} className="input ltr" value={f.labelEn} onChange={(e) => setField(i, { labelEn: e.target.value })} required />
            </div>
            <div className="field">
              <label htmlFor={`f-key-${i}`}>{t('admin.fieldKey')}</label>
              <input id={`f-key-${i}`} className="input ltr" value={f.key} onChange={(e) => setField(i, { key: e.target.value })} required pattern="[a-z][a-z0-9_]*" />
            </div>
            <div className="field">
              <label htmlFor={`f-type-${i}`}>{t('admin.fieldType')}</label>
              <select id={`f-type-${i}`} className="input" value={f.type} onChange={(e) => setField(i, { type: e.target.value as AttributeType })}>
                <option value="text">{t('admin.fieldText')}</option>
                <option value="number">{t('admin.fieldNumber')}</option>
                <option value="select">{t('admin.fieldSelect')}</option>
              </select>
            </div>
            {f.type === 'number' ? (
              <div className="field">
                <label htmlFor={`f-unit-${i}`}>{t('admin.fieldUnit')}</label>
                <input id={`f-unit-${i}`} className="input" value={f.unit} onChange={(e) => setField(i, { unit: e.target.value })} maxLength={12} />
              </div>
            ) : null}
          </div>
          {f.type === 'select' ? (
            <div className="field">
              <label htmlFor={`f-opt-${i}`}>{t('admin.fieldOptions')}</label>
              <textarea id={`f-opt-${i}`} className="input" dir="auto" value={f.options} onChange={(e) => setField(i, { options: e.target.value })} required />
            </div>
          ) : null}
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <label className="check">
              <input type="checkbox" checked={f.required} onChange={(e) => setField(i, { required: e.target.checked })} />
              {t('admin.fieldRequired')}
            </label>
            <button type="button" className="btn btn-link" onClick={() => setFields((list) => list.filter((_, j) => j !== i))}>
              {t('admin.removeField')}
            </button>
          </div>
        </fieldset>
      ))}
      <button type="button" className="btn btn-small btn-outline" style={{ alignSelf: 'flex-start' }} onClick={() => setFields((list) => [...list, { ...EMPTY_FIELD }])}>
        {t('admin.addField')}
      </button>

      <div className="decision">
        <button className="btn btn-ink" disabled={busy}>
          {busy ? t('common.loading') : t('admin.saveCategory')}
        </button>
        <button type="button" className="btn btn-outline" onClick={onCancel}>
          {t('admin.cancel')}
        </button>
      </div>
    </form>
  );
}
