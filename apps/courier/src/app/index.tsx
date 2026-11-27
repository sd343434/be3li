import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AccountPanel, AppText, colors, Direction, Icon, radius, space, useAuth, useI18n } from '@be3li/mobile-kit';
import { Be3liAppIcon } from '@be3li/ui/native';

/** Courier home. Delivery tasks arrive with the delivery phase. */
export default function Home() {
  const { status } = useAuth();
  const { t } = useI18n();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (status === 'signedOut') router.replace('/login');
  }, [status, router]);

  if (status !== 'signedIn') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.screen }}>
        <ActivityIndicator color={colors.brand} />
      </View>
    );
  }

  return (
    <Direction style={{ backgroundColor: colors.screen }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: space.lg, paddingTop: insets.top + space.lg, gap: space.xl }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <Be3liAppIcon variant="courier" size={48} />
          <AppText variant="title">{t('brand.courier')}</AppText>
        </View>

        <View
          style={{
            backgroundColor: colors.ink,
            borderRadius: radius.card,
            padding: space.xl,
            gap: space.sm,
          }}
        >
          <Icon name="box" size={28} color={colors.brand} />
          <AppText variant="title" style={{ color: colors.white }}>
            {t('courier.ready')}
          </AppText>
          <AppText style={{ color: '#D1D5DB' }}>{t('courier.readyBody')}</AppText>
        </View>

        <AccountPanel showSellerStatus={false} />
      </ScrollView>
    </Direction>
  );
}
