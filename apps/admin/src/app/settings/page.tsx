'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { ApiClientError, COUNTRIES, errorKey, formatPrice, type AdminSettings, type MessageKey, type Region } from '@be3li/shared';
import { useAuth, useI18n } from '@be3li/web-kit';
import { AdminShell } from '../AdminShell';

type Draft = Record<Exclude<keyof AdminSettings, 'regions' | 'autoAssign' | 'sameDayEnabled' | 'cardPaymentsEnabled'>, string> & {
  /** One region a line: the Arabic name, then "|", then the English name. */
  regionsText: string;
  /** Regions whose ids are kept when their names come back from the text. */
  knownRegions: Region[];
  autoAssign: boolean;
  sameDayEnabled: boolean;
  cardPaymentsEnabled: boolean;
};

const regionsToText = (regions: Region[]) => regions.map((r) => (r.ar === r.en ? r.ar : `${r.ar} | ${r.en}`)).join('\n');

/** Reads the regions box back. A known name keeps its id, so addresses saved under it stay valid; a new one gets an id from its English name. */
function textToRegions(text: string, known: Region[]): Region[] {
  const used = new Set<string>();
  return text
    .split('\n')
    .map((line) => line.split('|').map((part) => part.trim()))
    .filter(([ar]) => ar)
    .map(([ar, en], index) => {
      const name = en || ar;
      const match = known.find((r) => !used.has(r.id) && (r.ar === ar || r.en === name));
      let id = match?.id ?? (name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 36) || `region-${index + 1}`);
      for (let n = 2; used.has(id); n++) id = `${id.replace(/-\d+$/, '')}-${n}`;
      used.add(id);
      return { id, ar, en: name };
    });
}

type NumberKey = Exclude<keyof AdminSettings, 'country' | 'regions' | 'currency' | 'deliveryFeeMode' | 'autoAssign' | 'sameDayEnabled' | 'cardPaymentsEnabled' | 'cliqAlias' | 'cliqName'>;
interface NumberField {
  key: NumberKey;
  label: MessageKey;
  step: string;
  hint?: MessageKey;
  /** Shown only for this way of pricing delivery. */
  mode?: AdminSettings['deliveryFeeMode'];
}
const NUMBERS: NumberField[] = [
  { key: 'depositPercent', label: 'admin.depositPercent', step: '0.5' },
  { key: 'commissionPercent', label: 'admin.commissionPercent', step: '0.5', hint: 'admin.commissionNote' },
];
const DELIVERY: NumberField[] = [
  { key: 'deliveryBaseFee', label: 'admin.deliveryBaseFee', step: '0.05', mode: 'distance' },
  { key: 'deliveryFeePerKm', label: 'admin.deliveryFeePerKm', step: '0.05', mode: 'distance' },
  { key: 'deliveryFixedFee', label: 'admin.deliveryFixedFee', step: '0.05', mode: 'fixed' },
];
const SAME_DAY: NumberField[] = [
  { key: 'sameDayExtraFee', label: 'admin.sameDayExtraFee', step: '0.05' },
  { key: 'sameDayPlatformFee', label: 'admin.sameDayPlatformFee', step: '0.05', hint: 'admin.sameDayPlatformFeeHint' },
];
const AUCTIONS: NumberField[] = [
  { key: 'auctionEntryPercent', label: 'admin.auctionEntryPercent', step: '0.5' },
  { key: 'auctionSellerPercentLow', label: 'admin.auctionSellerPercentLow', step: '0.5' },
  { key: 'auctionSellerPercentHigh', label: 'admin.auctionSellerPercentHigh', step: '0.5' },
  { key: 'auctionBuyerFlatFee', label: 'admin.auctionBuyerFlatFee', step: '0.05' },
  { key: 'auctionBuyerPercentMid', label: 'admin.auctionBuyerPercentMid', step: '0.5' },
  { key: 'auctionBuyerPercentHigh', label: 'admin.auctionBuyerPercentHigh', step: '0.5' },
];
const COURIERS: NumberField[] = [{ key: 'courierSharePercent', label: 'admin.courierSharePercent', step: '1', hint: 'admin.courierShareHint' }];

/** العملة، العربون، العمولة، ورسوم التوصيل — بدون تحديث للكود. */
export default function SettingsPage() {
  const { status, api } = useAuth();
  const { t, locale } = useI18n();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);

  const toDraft = (s: AdminSettings): Draft => ({
    country: s.country,
    regionsText: regionsToText(s.regions),
    knownRegions: s.regions,
    currency: s.currency,
    depositPercent: String(s.depositPercent),
    commissionPercent: String(s.commissionPercent),
    deliveryBaseFee: String(s.deliveryBaseFee),
    deliveryFeePerKm: String(s.deliveryFeePerKm),
    deliveryFeeMode: s.deliveryFeeMode,
    deliveryFixedFee: String(s.deliveryFixedFee),
    sameDayExtraFee: String(s.sameDayExtraFee),
    courierSharePercent: String(s.courierSharePercent),
    autoAssign: s.autoAssign,
    sameDayEnabled: s.sameDayEnabled,
    sameDayPlatformFee: String(s.sameDayPlatformFee),
    cardPaymentsEnabled: s.cardPaymentsEnabled,
    cliqAlias: s.cliqAlias,
    cliqName: s.cliqName,
    auctionEntryPercent: String(s.auctionEntryPercent),
    auctionSellerPercentLow: String(s.auctionSellerPercentLow),
    auctionSellerPercentHigh: String(s.auctionSellerPercentHigh),
    auctionBuyerFlatFee: String(s.auctionBuyerFlatFee),
    auctionBuyerPercentMid: String(s.auctionBuyerPercentMid),
    auctionBuyerPercentHigh: String(s.auctionBuyerPercentHigh),
  });

  useEffect(() => {
    if (status === 'signedIn') void api.admin.getSettings().then((s) => setDraft(toDraft(s))).catch(() => setError('error.internal_error'));
  }, [status, api]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft) return;
    setBusy(true);
    setSaved(false);
    setError(null);
    try {
      const next = await api.admin.updateSettings({
        country: draft.country.trim().toUpperCase(),
        regions: textToRegions(draft.regionsText, draft.knownRegions),
        currency: draft.currency.trim(),
        depositPercent: Number(draft.depositPercent),
        commissionPercent: Number(draft.commissionPercent),
        deliveryBaseFee: Number(draft.deliveryBaseFee),
        deliveryFeePerKm: Number(draft.deliveryFeePerKm),
        deliveryFeeMode: draft.deliveryFeeMode === 'fixed' ? 'fixed' : 'distance',
        deliveryFixedFee: Number(draft.deliveryFixedFee),
        sameDayExtraFee: Number(draft.sameDayExtraFee),
        courierSharePercent: Number(draft.courierSharePercent),
        autoAssign: draft.autoAssign,
        sameDayEnabled: draft.sameDayEnabled,
        sameDayPlatformFee: Number(draft.sameDayPlatformFee),
        cardPaymentsEnabled: draft.cardPaymentsEnabled,
        cliqAlias: draft.cliqAlias,
        cliqName: draft.cliqName,
        auctionEntryPercent: Number(draft.auctionEntryPercent),
        auctionSellerPercentLow: Number(draft.auctionSellerPercentLow),
        auctionSellerPercentHigh: Number(draft.auctionSellerPercentHigh),
        auctionBuyerFlatFee: Number(draft.auctionBuyerFlatFee),
        auctionBuyerPercentMid: Number(draft.auctionBuyerPercentMid),
        auctionBuyerPercentHigh: Number(draft.auctionBuyerPercentHigh),
      });
      setDraft(toDraft(next));
      setSaved(true);
    } catch (e) {
      setError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');
    } finally {
      setBusy(false);
    }
  }

  const preset = draft ? COUNTRIES.find((c) => c.code === draft.country.toUpperCase()) : undefined;
  const fixed = draft?.deliveryFeeMode === 'fixed';
  const example = !draft ? 0 : fixed ? Number(draft.deliveryFixedFee) : Number(draft.deliveryBaseFee) + Number(draft.deliveryFeePerKm) * 10;

  const numberField = (field: NumberField) =>
    draft ? (
      <div className="field" key={field.key}>
        <label htmlFor={field.key}>{t(field.label)}</label>
        <input id={field.key} className="input ltr" style={{ textAlign: 'start' }} type="number" min={0} step={field.step} value={draft[field.key]} onChange={(e) => setDraft({ ...draft, [field.key]: e.target.value })} required />
        {field.hint ? <span className="hint">{t(field.hint)}</span> : null}
      </div>
    ) : null;

  return (
    <AdminShell>
      <h1>{t('admin.settings')}</h1>
      <p className="notice notice-info">{t('admin.settingsIntro')}</p>
      {!draft ? (
        <p className="muted">{t('common.loading')}</p>
      ) : (
        <form className="stack" onSubmit={save} style={{ maxWidth: 640 }}>
          <div className="field">
            <label htmlFor="country">{t('admin.country')}</label>
            <select
              id="country"
              className="input"
              value={preset ? preset.code : 'other'}
              onChange={(e) => {
                const chosen = COUNTRIES.find((c) => c.code === e.target.value);
                // A ready-made country brings its currency and regions; they can still be edited below.
                if (chosen) setDraft({ ...draft, country: chosen.code, currency: chosen.currency, regionsText: regionsToText(chosen.regions), knownRegions: [...draft.knownRegions, ...chosen.regions] });
                else setDraft({ ...draft, country: '' });
              }}
            >
              {COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {locale === 'ar' ? c.ar : c.en}
                </option>
              ))}
              <option value="other">{t('admin.countryOther')}</option>
            </select>
            <span className="hint">{t('admin.countryHint')}</span>
          </div>
          {preset ? null : (
            <div className="field">
              <label htmlFor="countryCode">{t('admin.countryCode')}</label>
              <input id="countryCode" className="input ltr" style={{ textAlign: 'start', textTransform: 'uppercase' }} maxLength={2} value={draft.country} onChange={(e) => setDraft({ ...draft, country: e.target.value })} required />
              <span className="hint">{t('admin.countryCodeHint')}</span>
            </div>
          )}
          <div className="field">
            <label htmlFor="regions">{t('admin.regions')}</label>
            <textarea id="regions" className="input" style={{ minHeight: 180, paddingBlock: 12 }} value={draft.regionsText} onChange={(e) => setDraft({ ...draft, regionsText: e.target.value })} required />
            <span className="hint">{t('admin.regionsHint')}</span>
          </div>
          <div className="field">
            <label htmlFor="currency">{t('admin.currency')}</label>
            <input id="currency" className="input ltr" style={{ textAlign: 'start', textTransform: 'uppercase' }} maxLength={3} value={draft.currency} onChange={(e) => setDraft({ ...draft, currency: e.target.value })} required />
            <span className="hint">{t('admin.currencyHint')}</span>
          </div>
          {NUMBERS.map(numberField)}
          <div className="field">
            <label htmlFor="deliveryFeeMode">{t('admin.deliveryFeeMode')}</label>
            <select id="deliveryFeeMode" className="input" value={draft.deliveryFeeMode} onChange={(e) => setDraft({ ...draft, deliveryFeeMode: e.target.value })}>
              <option value="distance">{t('admin.deliveryModeDistance')}</option>
              <option value="fixed">{t('admin.deliveryModeFixed')}</option>
            </select>
          </div>
          {DELIVERY.filter((field) => field.mode === (fixed ? 'fixed' : 'distance')).map(numberField)}
          <label className="check">
            <input id="sameDayEnabled" type="checkbox" checked={draft.sameDayEnabled} onChange={(e) => setDraft({ ...draft, sameDayEnabled: e.target.checked })} />
            {t('admin.sameDayEnabled')}
          </label>
          <span className="hint">{t('admin.sameDayEnabledHint')}</span>
          {draft.sameDayEnabled ? SAME_DAY.map(numberField) : null}
          {COURIERS.map(numberField)}
          <label className="check">
            <input id="autoAssign" type="checkbox" checked={draft.autoAssign} onChange={(e) => setDraft({ ...draft, autoAssign: e.target.checked })} />
            {t('admin.autoAssign')}
          </label>
          <span className="hint">{t('admin.autoAssignHint')}</span>
          <h2>{t('admin.cliqSection')}</h2>
          <div className="field">
            <label htmlFor="cliqAlias">{t('admin.cliqAlias')}</label>
            <input id="cliqAlias" className="input ltr" value={draft.cliqAlias} maxLength={60} onChange={(e) => setDraft({ ...draft, cliqAlias: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="cliqName">{t('admin.cliqName')}</label>
            <input id="cliqName" className="input" value={draft.cliqName} maxLength={60} onChange={(e) => setDraft({ ...draft, cliqName: e.target.value })} />
          </div>
          <label className="check">
            <input id="cardPaymentsEnabled" type="checkbox" checked={draft.cardPaymentsEnabled} onChange={(e) => setDraft({ ...draft, cardPaymentsEnabled: e.target.checked })} />
            {t('admin.cardPaymentsEnabled')}
          </label>
          <h2>{t('admin.auctionFees')}</h2>
          <span className="hint">{t('admin.auctionFeesHint')}</span>
          {AUCTIONS.map(numberField)}
          <span className="hint" data-testid="delivery-example">
            {t('admin.deliveryExample', { fee: formatPrice(Number.isFinite(example) ? example : 0, draft.currency.trim().toUpperCase() || null, locale) })}
          </span>
          {error ? <div role="alert" className="notice notice-error">{t(error)}</div> : null}
          {saved ? <div role="status" className="notice notice-success">{t('account.saved')}</div> : null}
          <button className="btn btn-ink" style={{ alignSelf: 'flex-start' }} disabled={busy}>{busy ? t('common.loading') : t('admin.saveSettings')}</button>
        </form>
      )}
    </AdminShell>
  );
}
