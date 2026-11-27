import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { AppText, Button, colors, Notice, radius, space, useAuth, useI18n } from '@be3li/mobile-kit';
import { ApiClientError, errorKey, type CheckoutQuote, type DeliverySpeed, type MessageKey, type PaymentMethod } from '@be3li/shared';
import { AddressPicker } from '../features/AddressPicker';
import { Chips } from '../features/Chips';
import { ListScreen } from '../features/ListScreen';
import { MoneyRow } from '../features/Money';
import { PayMethod, walletShort } from '../features/PayMethod';
import { usePlatform } from '../features/platform';

/** العنوان، ملخص الطلب، ودفع العربون. */
export default function CheckoutScreen() {
  const { t } = useI18n();
  const { api, user, refreshUser } = useAuth();
  const { price, deliveryLabel, sameDayExtraFee, sameDayEnabled, checkoutItems, setCheckoutItems, refreshCart } = usePlatform();
  const router = useRouter();
  const [addressId, setAddressId] = useState<string | null>(null);
  const [speed, setSpeed] = useState<DeliverySpeed>('next_day');
  const [method, setMethod] = useState<PaymentMethod>('card');
  const [quote, setQuote] = useState<CheckoutQuote | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const [done, setDone] = useState(false);

  const toError = (e: unknown): MessageKey => (e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');

  // The delivery fee depends on the address, so the summary follows the choice.
  useEffect(() => {
    if (!addressId || checkoutItems.length === 0) return setQuote(null);
    let cancelled = false;
    setError(null);
    api.orders
      .quote(checkoutItems, addressId, speed)
      .then((q) => !cancelled && setQuote(q))
      .catch((e) => !cancelled && (setQuote(null), setError(toError(e))));
    return () => {
      cancelled = true;
    };
  }, [api, addressId, checkoutItems, speed]);

  async function pay() {
    if (!addressId) return;
    setBusy(true);
    setError(null);
    try {
      const orders = await api.orders.place(checkoutItems, addressId, speed);
      // Each order is confirmed by its own deposit. If one fails, the rest stay
      // in «طلباتي» waiting for their deposit.
      for (const order of orders) await api.orders.payDeposit(order.id, method);
      await refreshUser();
      setCheckoutItems([]);
      await refreshCart();
      setDone(true);
    } catch (e) {
      setError(toError(e));
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <ListScreen title={t('checkout.title')} loading={false} empty={null}>
        <Notice tone="success" text={t('checkout.done')} />
        <Button testID="view-orders" label={t('checkout.viewOrders')} onPress={() => router.replace('/orders')} />
      </ListScreen>
    );
  }

  return (
    <ListScreen title={t('checkout.title')} loading={false} empty={checkoutItems.length === 0 ? t('cart.empty') : null}>
      <AddressPicker value={addressId} onChange={setAddressId} />

      {/* The choice appears only when same-day is on and at least one order can travel that way. */}
      {sameDayEnabled && quote?.orders.some((o) => o.delivery) ? (
        <View style={{ gap: space.sm }}>
          <AppText variant="title" style={{ fontSize: 18 }}>{t('checkout.speed')}</AppText>
          {quote.orders.some((o) => o.sameDayAvailable) ? (
            <Chips<DeliverySpeed>
              wrap
              testID="speed"
              value={speed}
              onChange={setSpeed}
              options={[
                { value: 'next_day', label: t('speed.next_day') },
                { value: 'same_day', label: `${t('speed.same_day')}${sameDayExtraFee > 0 ? ` ${t('checkout.speedExtra', { amount: price(sameDayExtraFee) })}` : ''}` },
              ]}
            />
          ) : (
            <AppText testID="same-day-unavailable" variant="muted" style={{ fontSize: 14 }}>{`${t('speed.next_day')} — ${t('checkout.sameDayUnavailable')}`}</AppText>
          )}
        </View>
      ) : null}

      {addressId ? (
        <View style={{ gap: space.md }}>
          <AppText variant="title" style={{ fontSize: 18 }}>{t('checkout.summary')}</AppText>
          {!quote && !error ? <ActivityIndicator color={colors.brand} /> : null}
          {quote?.orders.map((order, index) => (
            <View key={index} testID="quote-order" style={{ padding: space.lg, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border }}>
              <AppText variant="label" style={{ fontSize: 15, marginBottom: 4 }}>{order.sellerName}</AppText>
              {order.items.map((item) => (
                <MoneyRow key={item.listingId} label={`${item.title} × ${item.quantity}`} value={price(item.lineTotal)} />
              ))}
              {order.delivery ? (
                <>
                  <MoneyRow testID="delivery-fee" label={deliveryLabel(order.distanceKm)} value={price(order.deliveryFee)} />
                  {sameDayEnabled ? <AppText testID="order-speed" variant="muted" style={{ fontSize: 13 }}>{t(`speed.${order.deliverySpeed}`)}</AppText> : null}
                  {order.items.length > 1 ? <AppText variant="muted" style={{ fontSize: 13 }}>{t('checkout.oneDelivery')}</AppText> : null}
                </>
              ) : (
                <AppText variant="muted" style={{ fontSize: 13 }}>{t('checkout.pickupFromSeller')}</AppText>
              )}
            </View>
          ))}
          {quote ? (
            <View style={{ padding: space.lg, borderRadius: radius.card, backgroundColor: colors.bg }}>
              <MoneyRow testID="deposit-total" strong accent label={t('checkout.depositNow', { percent: quote.orders[0]?.depositPercent ?? 10 })} value={price(quote.depositTotal)} />
              <MoneyRow testID="remaining-total" label={t('checkout.remainingLater')} value={price(quote.remainingTotal)} />
              <AppText variant="muted" style={{ fontSize: 13, lineHeight: 20, marginTop: space.sm }}>{t('checkout.depositNote')}</AppText>
            </View>
          ) : null}
        </View>
      ) : null}

      {quote ? <PayMethod value={method} onChange={setMethod} amount={quote.depositTotal} /> : null}
      {error ? <Notice text={t(error)} /> : null}
      <Button
        testID="pay-deposit"
        label={t('checkout.payDeposit', { amount: quote ? price(quote.depositTotal) : '…' })}
        onPress={pay}
        loading={busy}
        disabled={!quote || walletShort(method, user?.walletBalance, quote.depositTotal)}
      />
      {method === 'card' ? <AppText variant="muted" style={{ textAlign: 'center', fontSize: 12, lineHeight: 18 }}>{t('checkout.mockNote')}</AppText> : null}
    </ListScreen>
  );
}
