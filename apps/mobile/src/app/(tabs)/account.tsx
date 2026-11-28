import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { AccountPanel, Button, space, useAuth, useI18n } from '@be3li/mobile-kit';
import { usePlatform } from '../../features/platform';
import { SellerStatusCard } from '../../features/SellerStatusCard';

export default function Account() {
  const { api, user, refreshUser } = useAuth();
  const { t } = useI18n();
  const router = useRouter();
  const { price } = usePlatform();
  const [rejectReason, setRejectReason] = useState<string | null>(null);

  // Coming back to this tab picks up a review decision made meanwhile.
  useFocusEffect(
    useCallback(() => {
      void refreshUser();
    }, [refreshUser]),
  );

  const sellerStatus = user?.sellerStatus;
  useFocusEffect(
    useCallback(() => {
      if (sellerStatus !== 'rejected') return setRejectReason(null);
      void api.seller.application().then((a) => setRejectReason(a?.rejectReason ?? null)).catch(() => undefined);
    }, [api, sellerStatus]),
  );

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, gap: space.lg }}>
      <SellerStatusCard rejectReason={rejectReason} />
      <View style={{ gap: space.sm }}>
        <Button testID="open-wallet" variant="outline" label={`${t('wallet.title')} · ${price(user?.walletBalance ?? '0')}`} onPress={() => router.push('/wallet')} />
        <Button testID="open-chats" variant="outline" label={t('chat.title')} onPress={() => router.push('/chats')} />
        {user?.role === 'seller' && user.sellerStatus === 'approved' ? (
          <Button testID="open-dashboard" variant="outline" label={t('dashb.title')} onPress={() => router.push('/dashboard')} />
        ) : null}
        <Button testID="open-orders" variant="outline" label={t('orders.title')} onPress={() => router.push('/orders')} />
        {user?.role === 'seller' ? (
          <Button testID="open-incoming" variant="outline" label={t('orders.incoming')} onPress={() => router.push('/incoming')} />
        ) : null}
        <Button testID="open-favorites" variant="outline" label={t('favorites.title')} onPress={() => router.push('/favorites')} />
        {user?.role === 'seller' ? (
          <Button testID="open-my-listings" variant="outline" label={t('mine.title')} onPress={() => router.push('/my-listings')} />
        ) : null}
        {user?.role === 'seller' && user.sellerStatus === 'approved' ? (
          <Button testID="open-subscription" variant="outline" label={t('sub.open')} onPress={() => router.push('/subscription')} />
        ) : null}
      </View>
      <AccountPanel />
    </ScrollView>
  );
}
