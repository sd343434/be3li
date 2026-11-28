import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, colors, Direction, radius, space, useAuth, useI18n } from '@be3li/mobile-kit';
import { notificationKey, orderStatusKey, type AppNotification } from '@be3li/shared';
import { ScreenHeader } from '../features/ScreenHeader';

export default function NotificationsScreen() {
  const { t, locale } = useI18n();
  const { status, api, refreshUser } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<AppNotification[] | null>(null);

  useEffect(() => {
    if (status === 'signedOut') router.replace('/login');
  }, [status, router]);

  useFocusEffect(
    useCallback(() => {
      if (status !== 'signedIn') return;
      void (async () => {
        try {
          const list = await api.notifications.list();
          setItems(list.items);
          if (list.unread > 0) await api.notifications.markAllRead();
          // A notification usually means the account changed (e.g. approved).
          await refreshUser();
        } catch {
          setItems([]);
        }
      })();
    }, [status, api, refreshUser]),
  );

  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-u-nu-latn' : 'en', { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <Direction style={{ backgroundColor: colors.screen, paddingTop: insets.top }}>
      <ScreenHeader title={t('notif.title')} />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }}>
        {items === null ? (
          <ActivityIndicator color={colors.brand} />
        ) : items.length === 0 ? (
          <AppText variant="muted" style={{ textAlign: 'center', paddingTop: space.xxl }}>
            {t('notif.empty')}
          </AppText>
        ) : (
          items.map((n) => (
            <Pressable
              key={n.id}
              testID="notification"
              accessibilityRole={n.data.orderId || n.data.auctionId ? 'link' : undefined}
              onPress={() => (n.data.orderId ? router.push(`/order/${n.data.orderId}`) : n.data.auctionId ? router.push(`/auction/${n.data.auctionId}`) : undefined)}
              style={{
                backgroundColor: n.readAt ? colors.surface : colors.bg,
                borderWidth: 1,
                borderColor: colors.border,
                borderRadius: radius.card,
                padding: space.lg,
                gap: space.xs,
              }}
            >
              <AppText>{t(notificationKey(n.type), { title: n.data.title ?? '', number: n.data.number ?? '', status: n.data.status ? t(orderStatusKey(n.data.status)) : '' })}</AppText>
              {n.data.reason ? <AppText variant="muted">{t('notif.reason', { reason: n.data.reason })}</AppText> : null}
              <AppText variant="muted" style={{ fontSize: 13 }}>{date.format(new Date(n.createdAt))}</AppText>
            </Pressable>
          ))
        )}
      </ScrollView>
    </Direction>
  );
}
