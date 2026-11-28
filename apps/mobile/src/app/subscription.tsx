import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { AppText, Button, colors, fonts, Icon, Notice, radius, space, useAuth, useI18n } from '@be3li/mobile-kit';
import { ApiClientError, errorKey, type MessageKey, type PaymentMethod, type SubscriptionInfo, type SubscriptionPlan } from '@be3li/shared';
import { ListScreen } from '../features/ListScreen';
import { PayMethod } from '../features/PayMethod';
import { usePlatform } from '../features/platform';

const TONE = { none: colors.muted, active: colors.usedText, grace: colors.brandText, expired: colors.danger } as const;

/** اشتراك العقارات: الحالة، الباقات، الدفع، والتجديد التلقائي. */
export default function SubscriptionScreen() {
  const { t, locale } = useI18n();
  const { api, status, user, refreshUser } = useAuth();
  const { price } = usePlatform();
  const [plans, setPlans] = useState<SubscriptionPlan[] | null>(null);
  const [info, setInfo] = useState<SubscriptionInfo | null>(null);
  const [planId, setPlanId] = useState<string | null>(null);
  const [method, setMethod] = useState<PaymentMethod>('card');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const [done, setDone] = useState(false);

  const approved = user?.role === 'seller' && user.sellerStatus === 'approved';

  useFocusEffect(
    useCallback(() => {
      if (status !== 'signedIn') return;
      void api.subscription.plans().then(setPlans).catch(() => setPlans([]));
      void api.subscription
        .get()
        .then((current) => {
          setInfo(current);
          setPlanId((chosen) => chosen ?? current.plan?.id ?? null);
        })
        .catch(() => undefined);
    }, [api, status]),
  );

  const fail = (e: unknown) => setError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');

  async function pay() {
    if (!planId) return;
    setBusy(true);
    setError(null);
    setDone(false);
    try {
      setInfo(await api.subscription.subscribe(planId, method, info?.autoRenew));
      setDone(true);
      await refreshUser();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  async function toggleAutoRenew(value: boolean) {
    if (!info) return;
    setInfo({ ...info, autoRenew: value });
    try {
      setInfo(await api.subscription.setAutoRenew(value));
      await refreshUser();
    } catch (e) {
      setInfo({ ...info });
      fail(e);
    }
  }

  const date = (iso: string | null) => (iso ? new Intl.DateTimeFormat(locale === 'ar' ? 'ar-u-nu-latn' : 'en', { dateStyle: 'long' }).format(new Date(iso)) : '');
  const name = (p: { nameAr: string; nameEn: string }) => (locale === 'ar' ? p.nameAr : p.nameEn);
  const chosen = plans?.find((p) => p.id === planId) ?? null;
  const subscribed = info !== null && info.status !== 'none';
  const payLabel: MessageKey = !subscribed ? 'sub.subscribe' : info.plan?.id === planId ? 'sub.renew' : 'sub.switch';

  return (
    <ListScreen title={t('sub.title')} loading={plans === null || info === null} empty={approved ? null : t('sub.sellersOnly')}>
      <AppText variant="muted" style={{ fontSize: 14, lineHeight: 22 }}>{t('sub.intro')}</AppText>

      {info ? (
        <View testID="sub-status" style={{ backgroundColor: colors.bg, borderRadius: radius.card, padding: space.lg, gap: space.xs }}>
          <AppText style={{ fontFamily: fonts.heading, fontSize: 18, color: TONE[info.status] }}>{t(`sub.status.${info.status}`)}</AppText>
          {info.plan ? <AppText>{t('sub.plan', { name: name(info.plan) })}</AppText> : null}
          {info.status === 'active' ? <AppText variant="muted">{t('sub.until', { date: date(info.periodEnd) })}</AppText> : null}
          {info.status === 'grace' ? <AppText style={{ color: colors.brandText }}>{t('sub.graceUntil', { date: date(info.graceEndsAt) })}</AppText> : null}
          {info.status === 'expired' ? <AppText style={{ color: colors.danger }}>{t('sub.expiredBody')}</AppText> : null}
          {info.plan ? (
            <AppText variant="muted">
              {info.plan.maxListings === null ? t('sub.usedUnlimited', { used: info.listingsUsed }) : t('sub.used', { used: info.listingsUsed, max: info.plan.maxListings })}
            </AppText>
          ) : null}
        </View>
      ) : null}

      {subscribed ? (
        <View style={{ gap: space.xs }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48, gap: space.md }}>
            <AppText variant="label" style={{ fontSize: 15, flex: 1 }}>{t('sub.autoRenew')}</AppText>
            <View style={{ width: 56, alignItems: 'center', direction: 'ltr' }}>
              <Switch testID="auto-renew" accessibilityLabel={t('sub.autoRenew')} value={info.autoRenew} onValueChange={toggleAutoRenew} trackColor={{ true: colors.brand, false: colors.border }} />
            </View>
          </View>
          <AppText variant="muted" style={{ fontSize: 13, lineHeight: 20 }}>{t('sub.autoRenewHint')}</AppText>
        </View>
      ) : null}

      <AppText variant="title" style={{ fontSize: 18 }}>{t('sub.choosePlan')}</AppText>
      {(plans ?? []).map((p) => {
        const active = p.id === planId;
        return (
          <Pressable
            key={p.id}
            testID="plan"
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            onPress={() => setPlanId(p.id)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.card, borderWidth: 1.5, borderColor: active ? colors.ink : colors.border, backgroundColor: colors.surface }}
          >
            <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: active ? colors.ink : colors.mutedSoft, alignItems: 'center', justifyContent: 'center' }}>
              {active ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.brand }} /> : null}
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <AppText style={{ fontFamily: fonts.heading, fontSize: 16 }}>{name(p)}</AppText>
              <AppText variant="muted" style={{ fontSize: 13, lineHeight: 20 }}>{p.maxListings === null ? t('sub.unlimited') : t('sub.listings', { count: p.maxListings })}</AppText>
            </View>
            <AppText style={{ fontFamily: fonts.heading, fontSize: 15, color: colors.brandText }}>{t('sub.perMonth', { price: price(p.price) })}</AppText>
          </Pressable>
        );
      })}

      <PayMethod value={method} onChange={setMethod} amount={chosen?.price ?? null} />
      {error ? <Notice text={t(error)} /> : null}
      {done ? <Notice tone="success" text={t('sub.done')} /> : null}
      <Button testID="subscribe" label={t(payLabel, { price: chosen ? price(chosen.price) : '' })} onPress={pay} loading={busy} disabled={!chosen} />
      <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="shield" size={16} color={colors.muted} />
        <AppText variant="muted" style={{ fontSize: 12, lineHeight: 18 }}>{t('checkout.mockNote')}</AppText>
      </View>
    </ListScreen>
  );
}
