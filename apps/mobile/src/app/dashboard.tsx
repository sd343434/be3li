import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppText, colors, fonts, radius, space, useAuth, useI18n } from '@be3li/mobile-kit';
import { orderStatusKey, type OrderStatus, type SellerDashboard } from '@be3li/shared';
import { ListScreen } from '../features/ListScreen';
import { usePlatform } from '../features/platform';
import { RatingLine } from '../features/Stars';

function Tile({ label, value, hint, tone = colors.ink, testID }: { label: string; value: string; hint?: string; tone?: string; testID?: string }) {
  return (
    <View testID={testID} style={{ flex: 1, minWidth: 140, padding: space.lg, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, gap: 2 }}>
      <AppText variant="muted" style={{ fontSize: 13, lineHeight: 20 }}>{label}</AppText>
      <AppText style={{ fontFamily: fonts.heading, fontSize: 20, lineHeight: 30, color: tone }}>{value}</AppText>
      {hint ? <AppText variant="muted" style={{ fontSize: 12, lineHeight: 18 }}>{hint}</AppText> : null}
    </View>
  );
}

/** لوحة البائع: المبيعات، المستحقات، الطلبات حسب الحالة، المشاهدات، والأكثر مبيعاً. */
export default function DashboardScreen() {
  const { t } = useI18n();
  const { api, status, user } = useAuth();
  const { price } = usePlatform();
  const router = useRouter();
  const [data, setData] = useState<SellerDashboard | null>(null);
  const approved = user?.role === 'seller' && user.sellerStatus === 'approved';

  useFocusEffect(
    useCallback(() => {
      if (status === 'signedIn' && approved) void api.listings.dashboard().then(setData).catch(() => undefined);
    }, [api, status, approved]),
  );

  const statuses = data ? (Object.entries(data.ordersByStatus) as [OrderStatus, number][]) : [];
  return (
    <ListScreen title={t('dashb.title')} loading={approved && data === null} empty={approved ? null : t('sub.sellersOnly')}>
      {data ? (
        <>
          <View style={{ backgroundColor: colors.ink, borderRadius: radius.card, padding: space.xl, gap: 4 }}>
            <AppText style={{ color: '#D1D5DB', fontSize: 14 }}>{t('dashb.sales')}</AppText>
            <AppText testID="dash-sales" style={{ fontFamily: fonts.heading, fontSize: 30, lineHeight: 42, color: colors.white }}>{price(data.salesTotal)}</AppText>
            <AppText style={{ color: '#D1D5DB', fontSize: 13, lineHeight: 20 }}>
              {`${t('dashb.salesCount', { count: data.salesCount })} · ${t('dashb.last30')}: ${price(data.salesLast30Days)}`}
            </AppText>
          </View>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
            <Tile testID="dash-earned" label={t('dashb.earned')} value={price(data.earned)} tone={colors.usedText} hint={`${t('dashb.commission')}: ${price(data.commissionTotal)}`} />
            <Tile testID="dash-pending" label={t('dashb.pending')} value={price(data.pending)} tone={colors.brandText} />
            <Tile testID="dash-views" label={t('dashb.views')} value={String(data.views)} />
            <Tile label={t('dashb.listings')} value={String(data.activeListings)} hint={data.hiddenListings > 0 ? t('dashb.hidden', { count: data.hiddenListings }) : undefined} />
          </View>
          <AppText variant="muted" style={{ fontSize: 12, lineHeight: 18 }}>{t('dashb.payoutNote')}</AppText>

          <View style={{ gap: space.xs }}>
            <AppText variant="title" style={{ fontSize: 18 }}>{t('dashb.rating')}</AppText>
            <RatingLine rating={data.rating.average} count={data.rating.count} />
          </View>

          <View style={{ gap: space.sm }}>
            <AppText variant="title" style={{ fontSize: 18 }}>{t('dashb.orders')}</AppText>
            {statuses.length === 0 ? (
              <AppText variant="muted">{t('dashb.noOrders')}</AppText>
            ) : (
              statuses.map(([s, count]) => (
                <Pressable key={s} testID="dash-status" accessibilityRole="link" onPress={() => router.push('/incoming')} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                  <AppText>{t(orderStatusKey(s))}</AppText>
                  <AppText variant="label">{count}</AppText>
                </Pressable>
              ))
            )}
          </View>

          <View style={{ gap: space.sm }}>
            <AppText variant="title" style={{ fontSize: 18 }}>{t('dashb.top')}</AppText>
            {data.topListings.length === 0 ? (
              <AppText variant="muted">{t('dashb.noTop')}</AppText>
            ) : (
              data.topListings.map((l, index) => (
                <Pressable key={l.listingId} testID="dash-top" accessibilityRole="link" onPress={() => router.push(`/listing/${l.listingId}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                  <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: index === 0 ? colors.brand : colors.bg, alignItems: 'center', justifyContent: 'center' }}>
                    <AppText style={{ fontFamily: fonts.button, fontSize: 13 }}>{index + 1}</AppText>
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText numberOfLines={1} style={{ fontFamily: fonts.button, fontSize: 15 }}>{l.title}</AppText>
                    <AppText variant="muted" style={{ fontSize: 12, lineHeight: 18 }}>{`${t('dashb.sold', { count: l.sold })} · ${t('dashb.viewsCount', { count: l.views })}`}</AppText>
                  </View>
                  <AppText variant="label">{price(l.revenue)}</AppText>
                </Pressable>
              ))
            )}
          </View>
        </>
      ) : null}
    </ListScreen>
  );
}
