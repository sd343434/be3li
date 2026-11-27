import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView } from 'react-native';
import { AccountPanel, space, useAuth } from '@be3li/mobile-kit';
import { SellerStatusCard } from '../../features/SellerStatusCard';

export default function Account() {
  const { api, user, refreshUser } = useAuth();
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
      <AccountPanel />
    </ScrollView>
  );
}
