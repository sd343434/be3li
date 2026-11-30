'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ApiClientError,
  errorKey,
  UPLOAD_MAX_BYTES,
  type MessageKey,
  type SellerApplication,
  type SellerStatus,
  type UploadRef,
} from '@be3li/shared';
import { useAuth, useI18n, useRegions } from '@be3li/web-kit';
import { SiteHeader } from '../SiteHeader';

type Doc = { status: 'empty' } | { status: 'uploading' } | { status: 'ready'; ref: UploadRef; name: string };

function DocumentInput({
  id,
  label,
  optional,
  value,
  onChange,
  onError,
}: {
  id: string;
  label: string;
  optional?: boolean;
  value: Doc;
  onChange(next: Doc): void;
  onError(key: MessageKey): void;
}) {
  const { t } = useI18n();
  const { api } = useAuth();

  async function pick(file: File | undefined) {
    if (!file) return;
    if (file.size > UPLOAD_MAX_BYTES) return onError('error.upload_too_large');
    const previous = value;
    onChange({ status: 'uploading' });
    try {
      onChange({ status: 'ready', ref: await api.uploadDocument(file), name: file.name });
    } catch (e) {
      onChange(previous);
      onError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');
    }
  }

  return (
    <div className="field">
      <label htmlFor={id}>
        {label}
        {optional ? <span className="muted" style={{ fontWeight: 400 }}> · {t('seller.optional')}</span> : null}
      </label>
      <input
        id={id}
        className="input file-input"
        type="file"
        accept="image/jpeg,image/png,image/webp,application/pdf"
        disabled={value.status === 'uploading'}
        onChange={(e) => pick(e.target.files?.[0])}
      />
      {value.status === 'uploading' ? <span className="hint">{t('seller.uploading')}</span> : null}
      {value.status === 'ready' ? (
        <span className="hint" style={{ color: 'var(--color-used-text)' }} data-testid={`${id}-ready`}>
          {t('seller.fileReady')}: <bdi>{value.name}</bdi>
        </span>
      ) : null}
    </div>
  );
}

function ApplyForm({ previous, onDone }: { previous: SellerApplication | null; onDone(): void }) {
  const { t, locale } = useI18n();
  const { api, user } = useAuth();
  const regions = useRegions();
  const [businessName, setBusinessName] = useState(previous?.businessName ?? '');
  const [contactPhone, setContactPhone] = useState(previous?.contactPhone ?? user?.phone ?? '');
  const [governorate, setGovernorate] = useState(previous?.governorate ?? '');
  const [city, setCity] = useState(previous?.city ?? '');
  const [address, setAddress] = useState(previous?.address ?? '');
  const [activityType, setActivityType] = useState(previous?.activityType ?? '');
  const [pickupAddress, setPickupAddress] = useState(previous?.pickupAddress ?? '');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    previous ? { lat: previous.pickupLat, lng: previous.pickupLng } : null,
  );
  const [idDoc, setIdDoc] = useState<Doc>({ status: 'empty' });
  const [crDoc, setCrDoc] = useState<Doc>({ status: 'empty' });
  const [locating, setLocating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);

  function locate() {
    if (!navigator.geolocation) return setError('error.location_denied');
    setLocating(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCoords({ lat: position.coords.latitude, lng: position.coords.longitude });
        setLocating(false);
      },
      () => {
        setError('error.location_denied');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  const complete = coords !== null && idDoc.status === 'ready' && crDoc.status !== 'uploading';

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!coords || idDoc.status !== 'ready') return;
    setBusy(true);
    setError(null);
    try {
      await api.seller.apply({
        businessName,
        contactPhone,
        governorate,
        city,
        address,
        activityType,
        idDocumentId: idDoc.ref.id,
        commercialRegisterId: crDoc.status === 'ready' ? crDoc.ref.id : undefined,
        pickupLat: coords.lat,
        pickupLng: coords.lng,
        pickupAddress,
      });
      onDone();
    } catch (e) {
      setError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={submit}>
      <p className="muted">{t('seller.applyIntro')}</p>
      <div className="field">
        <label htmlFor="businessName">{t('seller.businessName')}</label>
        <input id="businessName" className="input" value={businessName} onChange={(e) => setBusinessName(e.target.value)} required minLength={2} maxLength={80} />
      </div>
      <div className="field">
        <label htmlFor="contactPhone">{t('seller.contactPhone')}</label>
        <input id="contactPhone" className="input ltr" style={{ textAlign: 'start' }} type="tel" value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} required />
        <span className="hint">{t('auth.phoneHint')}</span>
      </div>
      <div className="field">
        <label htmlFor="governorate">{t('address.governorate')}</label>
        <select id="governorate" className="input" value={governorate} onChange={(e) => setGovernorate(e.target.value)} required>
          <option value="">{t('publish.choose')}</option>
          {regions.map((g) => (
            <option key={g.id} value={g.id}>
              {locale === 'ar' ? g.ar : g.en}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="city">{t('seller.city')}</label>
        <input id="city" className="input" value={city} onChange={(e) => setCity(e.target.value)} required minLength={2} maxLength={60} />
      </div>
      <div className="field">
        <label htmlFor="address">{t('seller.address')}</label>
        <input id="address" className="input" value={address} onChange={(e) => setAddress(e.target.value)} required minLength={5} maxLength={200} />
      </div>
      <div className="field">
        <label htmlFor="activityType">{t('seller.activityType')}</label>
        <input id="activityType" className="input" value={activityType} onChange={(e) => setActivityType(e.target.value)} required minLength={2} maxLength={80} />
        <span className="hint">{t('seller.activityHint')}</span>
      </div>

      <h2>{t('seller.documents')}</h2>
      <DocumentInput id="idDocument" label={t('seller.idDocument')} value={idDoc} onChange={setIdDoc} onError={setError} />
      <DocumentInput id="commercialRegister" label={t('seller.commercialRegister')} optional value={crDoc} onChange={setCrDoc} onError={setError} />
      <p className="hint">{t('seller.fileHint')}</p>

      <div>
        <h2>{t('seller.pickup')}</h2>
        <p className="muted">{t('seller.pickupIntro')}</p>
      </div>
      <button type="button" className="btn btn-outline" onClick={locate} disabled={locating}>
        {t(locating ? 'seller.locating' : 'seller.useMyLocation')}
      </button>
      {coords ? (
        <p className="notice notice-success" data-testid="location-set">
          {t('seller.locationSet', { coords: `⁦${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}⁩` })}
        </p>
      ) : (
        <p className="hint">{t('seller.locationHint')}</p>
      )}
      <div className="field">
        <label htmlFor="pickupAddress">{t('seller.pickupAddress')}</label>
        <input id="pickupAddress" className="input" value={pickupAddress} onChange={(e) => setPickupAddress(e.target.value)} required minLength={5} maxLength={200} />
        <span className="hint">{t('seller.pickupAddressHint')}</span>
      </div>

      {error ? (
        <div role="alert" className="notice notice-error">
          {t(error)}
        </div>
      ) : null}
      <button className="btn btn-brand btn-block" disabled={busy || !complete}>
        {busy ? t('common.loading') : t('seller.submit')}
      </button>
    </form>
  );
}

const STATUS_COPY: Record<Exclude<SellerStatus, 'none'>, { title: MessageKey; body?: MessageKey; tone: string }> = {
  pending: { title: 'seller.pendingTitle', body: 'seller.pendingBody', tone: 'notice-info' },
  approved: { title: 'seller.approvedTitle', body: 'seller.approvedBody', tone: 'notice-success' },
  rejected: { title: 'seller.rejectedTitle', tone: 'notice-error' },
  suspended: { title: 'seller.suspendedTitle', body: 'seller.suspendedBody', tone: 'notice-error' },
};

/** Apply for a seller account, or see where the application stands. */
export default function SellPage() {
  const { status, user, api, refreshUser } = useAuth();
  const { t } = useI18n();
  const router = useRouter();
  const [application, setApplication] = useState<SellerApplication | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (status === 'signedOut') router.replace('/login');
  }, [status, router]);

  const load = useCallback(async () => {
    await refreshUser();
    setApplication(await api.seller.application().catch(() => null));
  }, [api, refreshUser]);

  useEffect(() => {
    if (status === 'signedIn') void load();
  }, [status, load]);

  const loading = status !== 'signedIn' || !user || application === undefined;
  const sellerStatus = user?.sellerStatus ?? 'none';
  const showForm = sellerStatus === 'none' || (sellerStatus === 'rejected' && editing);
  const copy = STATUS_COPY[sellerStatus === 'none' ? 'pending' : sellerStatus];

  return (
    <>
      <SiteHeader />
      <main className="container">
        <div className="account stack">
          <h1>{t('seller.applyTitle')}</h1>
          {loading ? (
            <p className="muted">{t('common.loading')}</p>
          ) : showForm ? (
            <ApplyForm
              previous={application ?? null}
              onDone={() => {
                setEditing(false);
                void load();
              }}
            />
          ) : (
            <div className={`notice ${copy.tone} stack`} data-testid="seller-status">
              <strong>{t(copy.title)}</strong>
              {copy.body ? <span>{t(copy.body)}</span> : null}
              {sellerStatus === 'rejected' && application?.rejectReason ? (
                <span>{t('seller.rejectedBody', { reason: application.rejectReason })}</span>
              ) : null}
              {sellerStatus === 'rejected' ? (
                <button type="button" className="btn btn-ink" onClick={() => setEditing(true)}>
                  {t('seller.reapply')}
                </button>
              ) : null}
            </div>
          )}
        </div>
      </main>
    </>
  );
}
