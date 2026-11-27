import * as Location from 'expo-location';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppText, Button, colors, Field, fonts, Icon, Notice, radius, space, useAuth, useI18n } from '@be3li/mobile-kit';
import { ApiClientError, errorKey, type Address, type MessageKey } from '@be3li/shared';
import { GovernoratePicker } from './GovernoratePicker';

/** Pick one of the saved delivery addresses, or add a new one (with its map position). */
export function AddressPicker({ value, onChange }: { value: string | null; onChange(id: string | null): void }) {
  const { t } = useI18n();
  const { api, user } = useAuth();
  const [addresses, setAddresses] = useState<Address[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [label, setLabel] = useState('');
  const [governorate, setGovernorate] = useState<string | null>(null);
  const [city, setCity] = useState('');
  const [details, setDetails] = useState('');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);

  useEffect(() => {
    void api.addresses
      .list()
      .then((list) => {
        setAddresses(list);
        if (list.length === 0) setAdding(true);
        else if (!value) onChange(list[0].id);
      })
      .catch(() => setAddresses([]));
    // Runs once: the list is then kept in step locally.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api]);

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

  async function save() {
    if (!coords) return;
    setBusy(true);
    setError(null);
    try {
      const created = await api.addresses.create({ label, governorate: governorate ?? '', city, details, phone, lat: coords.lat, lng: coords.lng });
      setAddresses((list) => [created, ...(list ?? [])]);
      onChange(created.id);
      setAdding(false);
    } catch (e) {
      setError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');
    } finally {
      setBusy(false);
    }
  }

  const ready = governorate !== null && label.trim().length >= 2 && city.trim().length >= 2 && details.trim().length >= 5 && phone.trim().length >= 6 && coords !== null;

  return (
    <View style={{ gap: space.md }}>
      <AppText variant="title" style={{ fontSize: 18 }}>{t('checkout.address')}</AppText>
      {(addresses ?? []).map((address) => {
        const active = address.id === value;
        return (
          <Pressable
            key={address.id}
            testID="address-option"
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(address.id)}
            style={{ flexDirection: 'row', gap: space.md, alignItems: 'center', padding: space.lg, borderRadius: radius.card, borderWidth: 1.5, borderColor: active ? colors.ink : colors.border }}
          >
            <Icon name="pin" color={active ? colors.brand : colors.muted} />
            <View style={{ flex: 1 }}>
              <AppText style={{ fontFamily: fonts.button, fontSize: 15 }}>{address.label}</AppText>
              <AppText variant="muted" style={{ fontSize: 13, lineHeight: 20 }}>{`${address.city} · ${address.details}`}</AppText>
            </View>
          </Pressable>
        );
      })}

      {adding ? (
        <View testID="address-form" style={{ gap: space.md, padding: space.lg, borderRadius: radius.card, backgroundColor: colors.bg }}>
          {addresses?.length === 0 ? <AppText variant="muted">{t('checkout.noAddress')}</AppText> : null}
          <Field testID="address-label" label={t('checkout.addressLabel')} value={label} onChangeText={setLabel} maxLength={40} />
          <GovernoratePicker testID="address-governorate" value={governorate} onChange={setGovernorate} />
          <Field testID="address-city" label={t('listing.city')} value={city} onChangeText={setCity} maxLength={60} />
          <Field testID="address-details" label={t('checkout.addressDetails')} hint={t('seller.pickupAddressHint')} value={details} onChangeText={setDetails} maxLength={200} />
          <Field testID="address-phone" label={t('checkout.addressPhone')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" ltr />
          <Button testID="address-locate" variant="outline" label={t(locating ? 'seller.locating' : 'seller.useMyLocation')} onPress={locate} disabled={locating} />
          {coords ? <Notice tone="success" text={t('seller.locationSet', { coords: `⁦${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}⁩` })} /> : null}
          {error ? <Notice text={t(error)} /> : null}
          <Button testID="address-save" variant="ink" label={t('checkout.saveAddress')} onPress={save} loading={busy} disabled={!ready} />
        </View>
      ) : (
        <Button testID="address-add" variant="text" label={t('checkout.addAddress')} onPress={() => setAdding(true)} />
      )}
    </View>
  );
}
