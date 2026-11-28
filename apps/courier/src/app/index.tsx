import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AccountPanel, AppText, Button, colors, Direction, Field, fonts, Icon, Notice, radius, space, useAuth, useI18n } from '@be3li/mobile-kit';
import { ApiClientError, errorKey, formatPrice, type CourierHome, type DeliveryTask, type MessageKey, type Place } from '@be3li/shared';
import { Be3liAppIcon } from '@be3li/ui/native';

const REFRESH_MS = 15_000;

/** A stop on the route: who, where, with buttons to call and to open the map. */
function Stop({ label, place }: { label: string; place: Place }) {
  const { t } = useI18n();
  const link = { minHeight: 40, paddingHorizontal: space.md, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center' as const, justifyContent: 'center' as const };
  return (
    <View style={{ gap: 4 }}>
      <AppText variant="muted" style={{ fontSize: 12, lineHeight: 18 }}>{label}</AppText>
      <AppText style={{ fontFamily: fonts.button, fontSize: 15 }}>{place.name}</AppText>
      <AppText variant="muted" style={{ fontSize: 14 }}>{place.address}</AppText>
      <View style={{ flexDirection: 'row', gap: space.sm, marginTop: 4 }}>
        {/* The company warehouse is an address only, with no pin. */}
        {place.lat === 0 && place.lng === 0 ? null : (
          <Pressable accessibilityRole="link" onPress={() => Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${place.lat},${place.lng}`)} style={link}>
            <AppText style={{ fontFamily: fonts.button, fontSize: 13 }}>{t('delivery.openMap')}</AppText>
          </Pressable>
        )}
        <Pressable accessibilityRole="link" onPress={() => Linking.openURL(`tel:${place.phone}`)} style={link}>
          <AppText style={{ fontFamily: fonts.button, fontSize: 13 }}>{`${t('delivery.call')} ⁦${place.phone}⁩`}</AppText>
        </Pressable>
      </View>
    </View>
  );
}

function TaskCard({ task, money, onChanged }: { task: DeliveryTask; money(v: string): string; onChanged(): void }) {
  const { t } = useI18n();
  const { api } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const [code, setCode] = useState('');
  const [proofId, setProofId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      onChanged();
    } catch (e) {
      setError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');
    } finally {
      setBusy(false);
    }
  }

  async function takePhoto() {
    setError(null);
    // On a phone: the camera. In a browser there is no camera sheet, so pick a file.
    const result =
      Platform.OS === 'web'
        ? await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 })
        : await ImagePicker.requestCameraPermissionsAsync().then((p) =>
            p.granted ? ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.7 }) : ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 }),
          );
    if (result.canceled) return;
    const asset = result.assets[0];
    setUploading(true);
    try {
      const ref = await api.courier.uploadProof(asset.file ?? { uri: asset.uri, name: asset.fileName ?? 'proof.jpg', type: asset.mimeType ?? 'image/jpeg' });
      setProofId(ref.id);
    } catch (e) {
      setError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');
    } finally {
      setUploading(false);
    }
  }

  const cash = Number(task.cashToCollect) > 0;
  const done = task.status === 'delivered';
  // A company task in two legs: this driver does one of them, to or from the warehouse.
  const leg = task.stage;
  const statusText =
    task.status === 'offered' ? t('courier.newTask')
    : leg === 'pickup' && task.status === 'picked_up' ? t('courier.toWarehouse')
    : leg === 'delivery' && task.status === 'accepted' ? t('courier.fromWarehouse')
    : t(`courier.taskStatus.${task.status}`);

  return (
    <View testID="task" style={{ borderRadius: radius.card, borderWidth: 1.5, borderColor: task.status === 'offered' ? colors.brand : colors.border, padding: space.lg, gap: space.md, opacity: done ? 0.7 : 1 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm }}>
        <AppText style={{ fontFamily: fonts.heading, fontSize: 16 }}>{t('orders.number', { number: task.orderNumber })}</AppText>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {leg ? (
            <View testID="task-leg" style={{ backgroundColor: colors.ink, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 }}>
              <AppText style={{ fontFamily: fonts.button, fontSize: 12, lineHeight: 18, color: colors.white }}>{t(leg === 'pickup' ? 'courier.legPickup' : 'courier.legDelivery')}</AppText>
            </View>
          ) : null}
          <View style={{ backgroundColor: task.speed === 'same_day' ? colors.brand : colors.bg, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 }}>
            <AppText style={{ fontFamily: fonts.button, fontSize: 12, lineHeight: 18 }}>{t(`speed.${task.speed}`)}</AppText>
          </View>
        </View>
      </View>
      <AppText testID="task-status" style={{ fontFamily: fonts.button, fontSize: 14, color: done ? colors.usedText : colors.deliveryText }}>
        {statusText}
      </AppText>
      <AppText variant="muted" style={{ fontSize: 14 }}>{task.itemsSummary}</AppText>

      {done ? null : (
        <>
          <Stop label={t(leg === 'delivery' ? 'courier.warehousePick' : 'courier.pickup')} place={task.pickup} />
          <Stop label={t(leg === 'pickup' ? 'courier.warehouseDrop' : 'courier.dropoff')} place={task.dropoff} />
        </>
      )}

      <View style={{ backgroundColor: colors.bg, borderRadius: radius.button, padding: space.md, gap: 4 }}>
        {/* The pickup driver never meets the buyer, so there is nothing to say about cash. */}
        {leg === 'pickup' ? null : (
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <AppText variant="muted" style={{ fontSize: 14 }}>{cash ? t('courier.collectCash') : t('courier.paidOnline')}</AppText>
            {cash ? <AppText testID="task-cash" style={{ fontFamily: fonts.heading, fontSize: 15 }}>{money(task.cashToCollect)}</AppText> : null}
          </View>
        )}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <AppText variant="muted" style={{ fontSize: 14 }}>{t('courier.earn')}</AppText>
          <AppText style={{ fontFamily: fonts.heading, fontSize: 15, color: colors.brandText }}>{money(task.courierEarning)}</AppText>
        </View>
      </View>
      {leg === 'pickup' && task.status === 'picked_up' ? <AppText testID="warehouse-hint" variant="muted" style={{ fontSize: 13, lineHeight: 20 }}>{t('courier.toWarehouseHint')}</AppText> : null}

      {error ? <Notice text={t(error)} /> : null}

      {task.status === 'offered' ? (
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <View style={{ flex: 1.4 }}>
            <Button testID="accept" label={t('courier.accept')} loading={busy} onPress={() => run(() => api.courier.accept(task.id))} />
          </View>
          <View style={{ flex: 1 }}>
            <Button testID="reject" variant="outline" label={t('courier.reject')} disabled={busy} onPress={() => run(() => api.courier.reject(task.id))} />
          </View>
        </View>
      ) : null}
      {task.status === 'accepted' ? <Button testID="step" label={t(leg === 'delivery' ? 'courier.stepFromWarehouse' : 'courier.stepPickedUp')} loading={busy} onPress={() => run(() => api.courier.pickedUp(task.id))} /> : null}
      {task.status === 'picked_up' && leg !== 'pickup' ? <Button testID="step" label={t('courier.stepOnTheWay')} loading={busy} onPress={() => run(() => api.courier.onTheWay(task.id))} /> : null}
      {task.status === 'out_for_delivery' ? (
        <View style={{ gap: space.md }}>
          <AppText variant="label" style={{ fontSize: 15 }}>{t('courier.proof')}</AppText>
          <Pressable
            testID="proof-photo"
            accessibilityRole="button"
            disabled={uploading}
            onPress={takePhoto}
            style={{ minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, borderRadius: radius.button, borderWidth: 1.5, borderStyle: proofId ? 'solid' : 'dashed', borderColor: proofId ? colors.used : colors.mutedSoft }}
          >
            {uploading ? <ActivityIndicator color={colors.brand} /> : <Icon name={proofId ? 'check' : 'image'} color={proofId ? colors.usedText : colors.muted} />}
            <AppText style={{ fontFamily: fonts.button, fontSize: 15, color: proofId ? colors.usedText : colors.ink }}>{t(proofId ? 'courier.proofPhotoReady' : 'courier.proofPhoto')}</AppText>
          </Pressable>
          <Field
            testID="proof-code"
            label={t('courier.proofCode')}
            value={code}
            onChangeText={(v) => setCode(v.replace(/[^0-9]/g, '').slice(0, 4))}
            keyboardType="number-pad"
            maxLength={4}
            ltr
            style={{ fontFamily: fonts.heading, fontSize: 22, letterSpacing: 8, textAlign: 'center' }}
          />
          <Button
            testID="confirm-delivery"
            label={t('courier.confirmDelivery')}
            loading={busy}
            disabled={!proofId || code.length !== 4}
            onPress={() => run(() => api.courier.deliver(task.id, { code, proofUploadId: proofId! }))}
          />
        </View>
      ) : null}
    </View>
  );
}

/** Courier home: availability, today's numbers, and the tasks. */
export default function Home() {
  const { status, api } = useAuth();
  const { t, locale } = useI18n();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [data, setData] = useState<CourierHome | null>(null);
  const [currency, setCurrency] = useState<string | null>(null);
  const [error, setError] = useState<MessageKey | null>(null);
  const watcher = useRef<Location.LocationSubscription | null>(null);

  useEffect(() => {
    if (status === 'signedOut') router.replace('/login');
  }, [status, router]);

  const load = useCallback(async () => {
    try {
      setData(await api.courier.home());
    } catch {
      // Keep what is on screen; the next refresh tries again.
    }
  }, [api]);

  useEffect(() => {
    if (status !== 'signedIn') return;
    void load();
    void api.settings().then((s) => setCurrency(s.currency)).catch(() => undefined);
    const timer = setInterval(load, REFRESH_MS);
    return () => clearInterval(timer);
  }, [status, api, load]);

  const available = data?.courier.isAvailable ?? false;

  // While available, the position is sent to the server; it stops with the shift.
  useEffect(() => {
    if (status !== 'signedIn' || !available) return;
    let cancelled = false;
    void (async () => {
      try {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (!permission.granted) return setError('error.location_denied');
        const subscription = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.Balanced, timeInterval: 10_000, distanceInterval: 25 },
          (position) => void api.courier.sendLocation(position.coords.latitude, position.coords.longitude).catch(() => undefined),
        );
        if (cancelled) subscription.remove();
        else watcher.current = subscription;
      } catch {
        setError('error.location_denied');
      }
    })();
    return () => {
      cancelled = true;
      watcher.current?.remove();
      watcher.current = null;
    };
  }, [status, available, api]);

  async function toggle(next: boolean) {
    setError(null);
    try {
      const courier = await api.courier.setAvailable(next);
      setData((current) => (current ? { ...current, courier } : current));
    } catch (e) {
      setError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');
    }
  }

  if (status !== 'signedIn' || !data) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.screen }}>
        <ActivityIndicator color={colors.brand} />
      </View>
    );
  }

  const money = (value: string) => formatPrice(value, currency, locale);
  const stat = (label: string, value: string, testID: string) => (
    <View style={{ flex: 1, backgroundColor: colors.bg, borderRadius: radius.card, padding: space.md, gap: 2 }}>
      <AppText variant="muted" style={{ fontSize: 12, lineHeight: 18 }}>{label}</AppText>
      <AppText testID={testID} style={{ fontFamily: fonts.heading, fontSize: 17 }}>{value}</AppText>
    </View>
  );

  return (
    <Direction style={{ backgroundColor: colors.screen }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, paddingTop: insets.top + space.lg, paddingBottom: insets.bottom + space.xxl, gap: space.lg, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <Be3liAppIcon variant="courier" size={48} />
          <AppText variant="title">{t('brand.courier')}</AppText>
        </View>

        <View style={{ backgroundColor: available ? colors.ink : colors.bg, borderRadius: radius.card, padding: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <View style={{ flex: 1, gap: 2 }}>
            <AppText testID="availability" style={{ fontFamily: fonts.heading, fontSize: 20, color: available ? colors.white : colors.ink }}>
              {t(available ? 'courier.available' : 'courier.unavailable')}
            </AppText>
            <AppText style={{ fontSize: 13, lineHeight: 20, color: available ? '#D1D5DB' : colors.muted }}>
              {t(available ? 'courier.availableHint' : 'courier.unavailableHint')}
            </AppText>
          </View>
          {/* Its own left-to-right box: the web switch does not mirror cleanly in RTL. */}
          <View style={{ width: 56, alignItems: 'center', direction: 'ltr' }}>
            <Switch testID="availability-switch" accessibilityLabel={t('courier.available')} value={available} onValueChange={toggle} trackColor={{ true: colors.brand, false: colors.border }} />
          </View>
        </View>

        {error ? <Notice text={t(error)} /> : null}

        <View style={{ gap: space.sm }}>
          <AppText variant="label" style={{ fontSize: 15 }}>{t('courier.today')}</AppText>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            {stat(t('courier.delivered'), String(data.summary.deliveredToday), 'stat-delivered')}
            {stat(t('courier.earnings'), money(data.summary.earningsToday), 'stat-earnings')}
            {stat(t('courier.cashInHand'), money(data.summary.cashInHand), 'stat-cash')}
          </View>
        </View>

        <AppText variant="label" style={{ fontSize: 15 }}>{t('courier.tasks')}</AppText>
        {data.tasks.length === 0 ? (
          <AppText testID="no-tasks" variant="muted" style={{ textAlign: 'center', paddingVertical: space.xl }}>{t('courier.noTasks')}</AppText>
        ) : (
          data.tasks.map((task) => <TaskCard key={task.id} task={task} money={money} onChanged={load} />)
        )}

        <AccountPanel showSellerStatus={false} />
      </ScrollView>
    </Direction>
  );
}
