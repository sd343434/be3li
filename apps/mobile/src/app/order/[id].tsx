import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Image, Linking, View } from 'react-native';
import { AppText, Button, colors, Field, fonts, Icon, Notice, radius, space, useAuth, useI18n } from '@be3li/mobile-kit';
import { ApiClientError, errorKey, orderStatusKey, type MessageKey, type Order, type OrderDelivery, type OrderStatus, type PaymentMethod } from '@be3li/shared';
import { Badge } from '../../features/ListingCard';
import { ListScreen } from '../../features/ListScreen';
import { MoneyRow } from '../../features/Money';
import { statusTone } from '../../features/OrderList';
import { PayMethod, walletShort } from '../../features/PayMethod';
import { usePlatform } from '../../features/platform';
import { Stars } from '../../features/Stars';

const DELIVERY_STEPS: OrderStatus[] = ['deposit_paid', 'seller_confirmed', 'picked_up', 'out_for_delivery', 'delivered', 'completed'];
const PICKUP_STEPS: OrderStatus[] = ['deposit_paid', 'seller_confirmed', 'delivered', 'completed'];

/** تتبّع الطلب، المبالغ، والإجراءات المتاحة لكل طرف. */
export default function OrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, locale } = useI18n();
  const { api, user, status, refreshUser } = useAuth();
  const { price, deliveryLabel } = usePlatform();
  const [order, setOrder] = useState<Order | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [reviewed, setReviewed] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const [form, setForm] = useState<'cancel' | 'issue' | null>(null);
  const [reason, setReason] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('card');
  const [delivery, setDelivery] = useState<OrderDelivery | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (status === 'signedIn') void api.orders.get(id).then(setOrder).catch(() => setOrder(null));
    }, [api, id, status]),
  );

  // While a courier is involved, keep the delivery card (and the courier's position) fresh.
  const tracking = !!order && order.delivery && user?.id === order.buyer.id && ['seller_confirmed', 'picked_up', 'out_for_delivery'].includes(order.status);
  useEffect(() => {
    if (!tracking) return setDelivery(null);
    const refresh = () => {
      void api.orders.delivery(id).then(setDelivery).catch(() => undefined);
      void api.orders.get(id).then(setOrder).catch(() => undefined);
    };
    refresh();
    const timer = setInterval(refresh, 10_000);
    return () => clearInterval(timer);
  }, [api, id, tracking]);

  async function run(action: () => Promise<Order>) {
    setBusy(true);
    setError(null);
    try {
      setOrder(await action());
      // A payment or a refund may have changed the wallet balance.
      void refreshUser();
      setForm(null);
      setReason('');
    } catch (e) {
      setError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');
      // Someone else may have moved the order meanwhile: show its true state.
      void api.orders.get(id).then(setOrder).catch(() => undefined);
    } finally {
      setBusy(false);
    }
  }

  if (!order) {
    return <ListScreen title={t('orders.tracking')} loading={order === undefined} empty={order === null ? t('error.not_found') : null}>{null}</ListScreen>;
  }

  const isBuyer = user?.id === order.buyer.id;
  const isSeller = user?.id === order.seller.id;
  const closed = order.status === 'cancelled' || order.status === 'returned';
  const steps = order.delivery ? DELIVERY_STEPS : PICKUP_STEPS;
  const reached = steps.indexOf(order.status);
  const time = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-u-nu-latn' : 'en', { dateStyle: 'medium', timeStyle: 'short' });
  const at = (s: OrderStatus) => order.events.find((e) => e.status === s)?.createdAt;
  const canPayRemaining = isBuyer && !order.remainingPaidVia && ['deposit_paid', 'seller_confirmed', 'picked_up', 'out_for_delivery'].includes(order.status);
  const canCancel = (isBuyer && ['pending_deposit', 'deposit_paid'].includes(order.status)) || (isSeller && ['deposit_paid', 'seller_confirmed'].includes(order.status));

  return (
    <ListScreen title={t('orders.number', { number: order.number })} loading={false} empty={null}>
      <View style={{ gap: space.sm }}>
        <Badge label={order.status === 'picked_up' && order.warehouse?.at ? t('order.atWarehouse') : t(orderStatusKey(order.status))} tone={statusTone(order.status)} />
        <AppText variant="muted">{isSeller ? `${t('orders.buyer')}: ${order.buyer.name ?? ''} ⁦${order.buyer.phone}⁩` : order.seller.businessName}</AppText>
      </View>

      <View testID="order-items" style={{ gap: space.sm }}>
        {order.items.map((item) => (
          <View key={item.listingId} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <Image source={item.coverImageId ? { uri: api.mediaUrl(item.coverImageId) } : undefined} style={{ width: 56, height: 56, borderRadius: radius.button, backgroundColor: colors.bg }} />
            <View style={{ flex: 1 }}>
              <AppText numberOfLines={1} style={{ fontFamily: fonts.button, fontSize: 15 }}>{`${item.title} × ${item.quantity}`}</AppText>
              <AppText variant="muted" style={{ fontSize: 13 }}>{price(item.lineTotal)}</AppText>
            </View>
          </View>
        ))}
      </View>

      {closed ? (
        <Notice text={order.cancelledBy === 'system' ? t('orders.expired') : `${t(orderStatusKey(order.status))}${order.cancelReason ? ` — ${order.cancelReason}` : ''}${order.fundsStatus === 'refunded' && isBuyer ? `\n${t('orders.refunded')}` : ''}`} />
      ) : order.status === 'pending_deposit' ? (
        <Notice tone="info" text={t('orders.depositDue', { minutes: Math.max(1, Math.ceil((new Date(order.depositDueAt).getTime() - Date.now()) / 60000)) })} />
      ) : (
        <View testID="timeline" style={{ padding: space.lg, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, gap: space.md }}>
          <AppText variant="label" style={{ fontSize: 15 }}>{t('orders.tracking')}</AppText>
          {steps.flatMap((step, index) => {
            const row = (key: string, label: string, done: boolean, when?: string | null) => (
              <View key={key} testID={`step-${key}`} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                <View style={{ width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: done ? colors.brand : colors.border }}>
                  {done ? <Icon name="check" size={14} color={colors.ink} /> : null}
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontFamily: done ? fonts.button : fonts.text, fontSize: 15, color: done ? colors.ink : colors.mutedSoft }}>{label}</AppText>
                  {when ? <AppText variant="muted" style={{ fontSize: 12, lineHeight: 18 }}>{time.format(new Date(when))}</AppText> : null}
                </View>
              </View>
            );
            const rows = [row(step, t(orderStatusKey(step)), index <= reached, at(step))];
            // A delivery company's warehouse sits between the seller and the way to the buyer.
            if (step === 'picked_up' && order.warehouse) rows.push(row('warehouse', t('order.atWarehouse'), !!order.warehouse.at, order.warehouse.at));
            return rows;
          })}
        </View>
      )}

      {delivery ? (
        <View testID="delivery-card" style={{ padding: space.lg, borderRadius: radius.card, backgroundColor: colors.ink, gap: space.md }}>
          <AppText style={{ fontFamily: fonts.heading, fontSize: 17, color: colors.white }}>{`${t('delivery.title')} · ${t(`speed.${order.deliverySpeed}`)}`}</AppText>
          {delivery.courier ? (
            <View style={{ gap: 2 }}>
              <AppText style={{ color: '#D1D5DB', fontSize: 13 }}>{t('delivery.courier')}</AppText>
              <AppText style={{ fontFamily: fonts.button, fontSize: 16, color: colors.white }}>{`${delivery.courier.name ?? ''} · ${delivery.courier.vehicleType} \u2066${delivery.courier.vehiclePlate}\u2069`}</AppText>
              <AppText accessibilityRole="link" onPress={() => Linking.openURL(`tel:${delivery.courier!.phone}`)} style={{ color: colors.brand, fontFamily: fonts.button, fontSize: 15 }}>
                {`${t('delivery.call')} \u2066${delivery.courier.phone}\u2069`}
              </AppText>
            </View>
          ) : (
            <AppText testID="delivery-wait" style={{ color: '#D1D5DB' }}>{t(delivery.status === 'at_warehouse' ? 'delivery.atWarehouse' : 'delivery.waitingCourier')}</AppText>
          )}
          <View style={{ backgroundColor: colors.white, borderRadius: radius.button, padding: space.md, alignItems: 'center', gap: 2 }}>
            <AppText variant="muted" style={{ fontSize: 13 }}>{t('delivery.code')}</AppText>
            <AppText testID="confirm-code" style={{ fontFamily: fonts.heading, fontSize: 30, lineHeight: 40, letterSpacing: 10 }}>{delivery.confirmCode}</AppText>
            <AppText variant="muted" style={{ fontSize: 12, lineHeight: 18, textAlign: 'center' }}>{t('delivery.codeHint')}</AppText>
          </View>
          {delivery.location ? (
            <View testID="live-location" style={{ gap: 4 }}>
              <AppText style={{ color: '#D1D5DB', fontSize: 13 }}>{`${t('delivery.liveLocation')} · ${t('delivery.updatedAt', { time: time.format(new Date(delivery.location.at)) })}`}</AppText>
              <AppText
                accessibilityRole="link"
                onPress={() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${delivery.location!.lat},${delivery.location!.lng}`)}
                style={{ color: colors.brand, fontFamily: fonts.button, fontSize: 15 }}
              >
                {`${t('delivery.openMap')} \u2066(${delivery.location.lat.toFixed(4)}, ${delivery.location.lng.toFixed(4)})\u2069`}
              </AppText>
            </View>
          ) : null}
        </View>
      ) : null}

      <View style={{ padding: space.lg, borderRadius: radius.card, backgroundColor: colors.bg }}>
        <MoneyRow label={t('checkout.items')} value={price(order.itemsTotal)} />
        {order.delivery ? <MoneyRow label={deliveryLabel(order.distanceKm)} value={price(order.deliveryFee)} /> : null}
        {Number(order.buyerFee) > 0 ? <MoneyRow testID="buyer-fee" label={t('orders.auctionFee')} value={price(order.buyerFee)} /> : null}
        <MoneyRow label={t('orders.deposit', { percent: order.depositPercent })} value={price(order.depositAmount)} />
        <MoneyRow testID="order-remaining" strong label={t(order.remainingPaidVia === 'online' ? 'orders.remainingPaidOnline' : order.remainingPaidVia === 'cod' ? 'orders.remainingPaidCod' : 'orders.remaining')} value={price(order.remainingAmount)} />
        {isSeller && order.sellerPayout ? (
          <>
            <MoneyRow label={t('orders.commission')} value={price(order.commissionAmount ?? '0')} />
            <MoneyRow testID="seller-payout" strong accent label={t('orders.payout')} value={price(order.sellerPayout)} />
          </>
        ) : null}
        {order.fundsStatus !== 'none' ? (
          <AppText testID="funds" variant="muted" style={{ fontSize: 13, marginTop: space.sm }}>
            {t(order.fundsStatus === 'held' ? 'orders.fundsHeld' : order.fundsStatus === 'released' ? 'orders.fundsReleased' : 'orders.fundsRefunded')}
          </AppText>
        ) : null}
      </View>

      <AppText variant="muted" style={{ fontSize: 14 }}>{`${t('checkout.address')}: ${order.address.city} · ${order.address.details}`}</AppText>

      {order.issueReason ? <Notice tone="info" text={isBuyer ? t('orders.issueSent') : t('admin.issue', { reason: order.issueReason })} /> : null}
      {error ? <Notice text={t(error)} /> : null}

      {form ? (
        <View style={{ gap: space.md }}>
          <Field testID="reason" label={t(form === 'cancel' ? 'orders.cancelReason' : 'orders.issueReason')} hint={t('admin.reasonHint')} value={reason} onChangeText={setReason} maxLength={500} />
          <Button
            testID="submit-reason"
            variant="ink"
            label={t(form === 'cancel' ? 'orders.confirmCancel' : 'orders.sendIssue')}
            loading={busy}
            disabled={reason.trim().length < 5}
            onPress={() => run(() => (form === 'cancel' ? api.orders.cancel(order.id, reason.trim()) : api.orders.reportIssue(order.id, reason.trim())))}
          />
          <Button variant="text" label={t('admin.cancel')} onPress={() => setForm(null)} />
        </View>
      ) : (
        <View style={{ gap: space.sm }}>
          {isBuyer && (order.status === 'pending_deposit' || canPayRemaining) ? (
            <PayMethod value={method} onChange={setMethod} amount={order.status === 'pending_deposit' ? order.depositAmount : order.remainingAmount} />
          ) : null}
          {isBuyer && order.status === 'pending_deposit' ? (
            <Button
              testID="pay-deposit"
              label={t('orders.payDeposit', { amount: price(order.depositAmount) })}
              loading={busy}
              disabled={walletShort(method, user?.walletBalance, order.depositAmount)}
              onPress={() => run(() => api.orders.payDeposit(order.id, method))}
            />
          ) : null}
          {canPayRemaining ? (
            <Button
              testID="pay-remaining"
              variant="outline"
              label={t('orders.payRemaining', { amount: price(order.remainingAmount) })}
              loading={busy}
              disabled={walletShort(method, user?.walletBalance, order.remainingAmount)}
              onPress={() => run(() => api.orders.payRemaining(order.id, method))}
            />
          ) : null}
          {isSeller && order.status === 'deposit_paid' ? (
            <Button testID="seller-confirm" label={t('orders.sellerConfirm')} loading={busy} onPress={() => run(() => api.orders.sellerConfirm(order.id))} />
          ) : null}
          {isSeller && !order.delivery && order.status === 'seller_confirmed' ? (
            <Button testID="hand-over" label={t('orders.handOver')} loading={busy} onPress={() => run(() => api.orders.handOver(order.id))} />
          ) : null}
          {isBuyer && order.status === 'delivered' ? (
            <>
              <Button testID="confirm-received" label={t('orders.confirmReceived')} loading={busy} onPress={() => run(() => api.orders.confirmReceived(order.id))} />
              <AppText variant="muted" style={{ textAlign: 'center', fontSize: 13 }}>{t('orders.confirmReceivedHint')}</AppText>
              {order.issueReason ? null : <Button testID="report-issue" variant="text" label={t('orders.reportIssue')} onPress={() => setForm('issue')} />}
            </>
          ) : null}
          {canCancel ? <Button testID="cancel-order" variant="text" label={t('orders.cancel')} onPress={() => setForm('cancel')} /> : null}
        </View>
      )}

      {/* After the sale went through, each side rates the other once. */}
      {order.status === 'completed' && (isBuyer || isSeller) ? (
        reviewed || order.reviewed ? (
          reviewed ? <Notice tone="success" text={t('review.thanks')} /> : null
        ) : (
          <View testID="review-form" style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, padding: space.lg, gap: space.md }}>
            <AppText variant="label" style={{ fontSize: 16 }}>{t(isBuyer ? 'review.rateSeller' : 'review.rateBuyer')}</AppText>
            <Stars value={stars} onChange={setStars} size={34} />
            <Field testID="review-comment" label={t('review.comment')} value={comment} onChangeText={setComment} multiline maxLength={500} style={{ minHeight: 80, paddingVertical: space.md, textAlignVertical: 'top' }} />
            <Button
              testID="review-send"
              variant="ink"
              label={t('review.send')}
              loading={busy}
              disabled={stars < 1}
              onPress={async () => {
                setBusy(true);
                setError(null);
                try {
                  await api.reviews.create(order.id, { rating: stars, comment });
                  setReviewed(true);
                } catch (e) {
                  setError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');
                } finally {
                  setBusy(false);
                }
              }}
            />
          </View>
        )
      ) : null}
    </ListScreen>
  );
}
