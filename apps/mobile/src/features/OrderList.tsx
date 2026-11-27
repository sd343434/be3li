import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { AppText, colors, fonts, radius, space, useAuth, useI18n } from '@be3li/mobile-kit';
import { orderStatusKey, type Order, type OrderStatus } from '@be3li/shared';
import { Badge } from './ListingCard';
import { ListScreen } from './ListScreen';
import { usePlatform } from './platform';

/** «سماعة × 1» for one product, or the first product and a count for several. */
export const orderTitle = (order: Order, countLabel: string) =>
  order.items.length === 1 ? `${order.items[0].title} × ${order.items[0].quantity}` : `${order.items[0]?.title ?? ''} · ${countLabel}`;

export const statusTone = (status: OrderStatus) =>
  status === 'cancelled' || status === 'returned' ? 'danger' : status === 'completed' ? 'used' : status === 'pending_deposit' ? 'muted' : 'delivery';

/** A list of orders, as the buyer («طلباتي») or as the seller («الطلبات الواردة»). */
export function OrderList({ side }: { side: 'buyer' | 'seller' }) {
  const { t } = useI18n();
  const { api, status } = useAuth();
  const { price } = usePlatform();
  const router = useRouter();
  const [orders, setOrders] = useState<Order[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (status !== 'signedIn') return;
      void (side === 'buyer' ? api.orders.mine() : api.orders.selling()).then(setOrders).catch(() => setOrders([]));
    }, [api, status, side]),
  );

  return (
    <ListScreen
      title={t(side === 'buyer' ? 'orders.title' : 'orders.incoming')}
      loading={orders === null}
      empty={orders?.length === 0 ? t(side === 'buyer' ? 'orders.empty' : 'orders.incomingEmpty') : null}
    >
      {(orders ?? []).map((order) => (
        <Pressable
          key={order.id}
          testID="order-row"
          accessibilityRole="link"
          onPress={() => router.push(`/order/${order.id}`)}
          style={{ flexDirection: 'row', gap: space.md, padding: space.md, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border }}
        >
          <Image source={order.items[0]?.coverImageId ? { uri: api.mediaUrl(order.items[0].coverImageId) } : undefined} style={{ width: 72, height: 72, borderRadius: radius.button, backgroundColor: colors.bg }} />
          <View style={{ flex: 1, gap: 3 }}>
            <AppText variant="muted" style={{ fontSize: 12, lineHeight: 18 }}>{t('orders.number', { number: order.number })}</AppText>
            <AppText numberOfLines={1} style={{ fontFamily: fonts.button, fontSize: 15 }}>{orderTitle(order, t('orders.itemsCount', { count: order.items.length }))}</AppText>
            <AppText style={{ fontFamily: fonts.heading, fontSize: 14, color: colors.brandText }}>{price(order.itemsTotal)}</AppText>
            <Badge label={t(orderStatusKey(order.status))} tone={statusTone(order.status)} />
          </View>
        </Pressable>
      ))}
    </ListScreen>
  );
}
