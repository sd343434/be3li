import * as DocumentPicker from 'expo-document-picker';
import * as Location from 'expo-location';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppText, Button, colors, Field, fonts, Icon, Notice, radius, space, useAuth, useI18n } from '@be3li/mobile-kit';
import { GovernoratePicker } from './GovernoratePicker';
import {
  ApiClientError,
  errorKey,
  UPLOAD_MAX_BYTES,
  type MessageKey,
  type SellerApplication,
  type UploadRef,
} from '@be3li/shared';

type DocState = { status: 'empty' } | { status: 'uploading' } | { status: 'ready'; ref: UploadRef; name: string };

function DocumentField({
  label,
  optional,
  value,
  onChange,
  onError,
  testID,
}: {
  label: string;
  optional?: boolean;
  value: DocState;
  onChange(next: DocState): void;
  onError(key: MessageKey): void;
  testID: string;
}) {
  const { t } = useI18n();
  const { api } = useAuth();

  async function pick() {
    const result = await DocumentPicker.getDocumentAsync({ type: ['image/*', 'application/pdf'], copyToCacheDirectory: true });
    if (result.canceled) return;
    const asset = result.assets[0];
    if (asset.size && asset.size > UPLOAD_MAX_BYTES) return onError('error.upload_too_large');
    const previous = value;
    onChange({ status: 'uploading' });
    try {
      // In a browser the picker hands over a File; on a phone, a local file URI.
      const ref = await api.uploadDocument(
        asset.file ?? { uri: asset.uri, name: asset.name, type: asset.mimeType ?? 'application/octet-stream' },
      );
      onChange({ status: 'ready', ref, name: asset.name });
    } catch (e) {
      onChange(previous);
      onError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');
    }
  }

  const ready = value.status === 'ready';
  return (
    <View style={{ gap: space.sm }}>
      <AppText variant="label">
        {label}
        {optional ? <AppText variant="muted" style={{ fontSize: 13 }}>{`  · ${t('seller.optional')}`}</AppText> : null}
      </AppText>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        disabled={value.status === 'uploading'}
        onPress={pick}
        style={{
          minHeight: 56,
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.md,
          paddingHorizontal: space.lg,
          borderRadius: radius.button,
          borderWidth: 1.5,
          borderStyle: ready ? 'solid' : 'dashed',
          borderColor: ready ? colors.used : colors.border,
          backgroundColor: ready ? '#F0FAF8' : colors.surface,
        }}
      >
        <Icon name={ready ? 'check' : 'file'} color={ready ? colors.usedText : colors.muted} />
        <View style={{ flex: 1 }}>
          <AppText numberOfLines={1} style={{ fontFamily: fonts.button, fontSize: 15, color: ready ? colors.usedText : colors.ink }}>
            {value.status === 'uploading' ? t('seller.uploading') : ready ? value.name : t('seller.chooseFile')}
          </AppText>
          {ready ? <AppText variant="muted" style={{ fontSize: 13, lineHeight: 18 }}>{t('seller.changeFile')}</AppText> : null}
        </View>
      </Pressable>
    </View>
  );
}

/** The seller application: details, documents, and the physical pickup point. */
export function SellerApplyForm({ previous, onDone }: { previous: SellerApplication | null; onDone(): void }) {
  const { t } = useI18n();
  const { api, user } = useAuth();

  // After a rejection the old answers are filled in, ready to correct.
  const [businessName, setBusinessName] = useState(previous?.businessName ?? '');
  const [contactPhone, setContactPhone] = useState(previous?.contactPhone ?? user?.phone ?? '');
  const [governorate, setGovernorate] = useState<string | null>(previous?.governorate ?? null);
  const [city, setCity] = useState(previous?.city ?? '');
  const [address, setAddress] = useState(previous?.address ?? '');
  const [activityType, setActivityType] = useState(previous?.activityType ?? '');
  const [pickupAddress, setPickupAddress] = useState(previous?.pickupAddress ?? '');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    previous ? { lat: previous.pickupLat, lng: previous.pickupLng } : null,
  );
  const [idDoc, setIdDoc] = useState<DocState>({ status: 'empty' });
  const [crDoc, setCrDoc] = useState<DocState>({ status: 'empty' });
  const [locating, setLocating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);

  async function locate() {
    setLocating(true);
    setError(null);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) throw new Error('denied');
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setCoords({ lat: position.coords.latitude, lng: position.coords.longitude });
    } catch {
      setError('error.location_denied');
    } finally {
      setLocating(false);
    }
  }

  const complete =
    governorate !== null &&
    businessName.trim().length >= 2 &&
    contactPhone.trim().length >= 6 &&
    city.trim().length >= 2 &&
    address.trim().length >= 5 &&
    activityType.trim().length >= 2 &&
    pickupAddress.trim().length >= 5 &&
    coords !== null &&
    idDoc.status === 'ready' &&
    crDoc.status !== 'uploading';

  async function submit() {
    if (!complete || !coords || idDoc.status !== 'ready') return;
    setBusy(true);
    setError(null);
    try {
      await api.seller.apply({
        businessName,
        contactPhone,
        governorate: governorate ?? '',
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
    <View style={{ gap: space.lg }}>
      <AppText variant="muted">{t('seller.applyIntro')}</AppText>

      <Field testID="businessName" label={t('seller.businessName')} value={businessName} onChangeText={setBusinessName} maxLength={80} />
      <Field testID="contactPhone" label={t('seller.contactPhone')} hint={t('auth.phoneHint')} value={contactPhone} onChangeText={setContactPhone} keyboardType="phone-pad" ltr />
      <GovernoratePicker testID="governorate" value={governorate} onChange={setGovernorate} />
      <Field testID="city" label={t('seller.city')} value={city} onChangeText={setCity} maxLength={60} />
      <Field testID="address" label={t('seller.address')} value={address} onChangeText={setAddress} maxLength={200} />
      <Field testID="activityType" label={t('seller.activityType')} hint={t('seller.activityHint')} value={activityType} onChangeText={setActivityType} maxLength={80} />

      <View style={{ gap: space.md }}>
        <AppText variant="title" style={{ fontSize: 18 }}>{t('seller.documents')}</AppText>
        <DocumentField testID="idDocument" label={t('seller.idDocument')} value={idDoc} onChange={setIdDoc} onError={setError} />
        <DocumentField testID="commercialRegister" label={t('seller.commercialRegister')} optional value={crDoc} onChange={setCrDoc} onError={setError} />
        <AppText variant="muted" style={{ fontSize: 13, lineHeight: 20 }}>{t('seller.fileHint')}</AppText>
      </View>

      <View style={{ gap: space.md }}>
        <View>
          <AppText variant="title" style={{ fontSize: 18 }}>{t('seller.pickup')}</AppText>
          <AppText variant="muted">{t('seller.pickupIntro')}</AppText>
        </View>
        <Button testID="locate" variant="outline" label={t(locating ? 'seller.locating' : 'seller.useMyLocation')} onPress={locate} disabled={locating} />
        {coords ? (
          <Notice tone="success" text={t('seller.locationSet', { coords: `⁦${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}⁩` })} />
        ) : (
          <AppText variant="muted" style={{ fontSize: 13, lineHeight: 20 }}>{t('seller.locationHint')}</AppText>
        )}
        <Field testID="pickupAddress" label={t('seller.pickupAddress')} hint={t('seller.pickupAddressHint')} value={pickupAddress} onChangeText={setPickupAddress} maxLength={200} />
      </View>

      {error ? <Notice text={t(error)} /> : null}
      <Button testID="submit-application" label={t('seller.submit')} onPress={submit} loading={busy} disabled={!complete} />
    </View>
  );
}
