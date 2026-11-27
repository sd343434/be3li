import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { ScrollView } from 'react-native';
import { AppText, space, useAuth, useI18n } from '@be3li/mobile-kit';
import { canPublish } from '@be3li/shared';
import { ComingSoon } from '../../components/ComingSoon';
import { SellerStatusCard } from '../../features/SellerStatusCard';

/** «أضف إعلان»: only verified sellers get past this screen. */
export default function Add() {
  const { t } = useI18n();
  const { user, refreshUser } = useAuth();

  useFocusEffect(
    useCallback(() => {
      void refreshUser();
    }, [refreshUser]),
  );

  if (user && canPublish(user)) return <ComingSoon title="nav.add" icon="plus" />;

  return (
    <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg }}>
      <AppText variant="heading" accessibilityRole="header">
        {t('nav.add')}
      </AppText>
      <AppText variant="muted">{t('seller.addNeedsApproval')}</AppText>
      <SellerStatusCard />
    </ScrollView>
  );
}
