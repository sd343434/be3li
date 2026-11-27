import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, Direction, space, useAuth, useI18n } from '@be3li/mobile-kit';
import type { SellerApplication } from '@be3li/shared';
import { ScreenHeader } from '../features/ScreenHeader';
import { SellerApplyForm } from '../features/SellerApplyForm';
import { SellerStatusCard } from '../features/SellerStatusCard';

/** Apply for a seller account, or see where the application stands. */
export default function SellerScreen() {
  const { t } = useI18n();
  const { status, user, api, refreshUser } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [application, setApplication] = useState<SellerApplication | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (status === 'signedOut') router.replace('/login');
  }, [status, router]);

  const load = useCallback(async () => {
    await refreshUser();
    setApplication(await api.seller.application().catch(() => null));
  }, [api, refreshUser]);

  useFocusEffect(
    useCallback(() => {
      if (status === 'signedIn') void load();
    }, [status, load]),
  );

  const loading = status !== 'signedIn' || !user || application === undefined;
  const showForm = !loading && (user.sellerStatus === 'none' || (user.sellerStatus === 'rejected' && editing));

  return (
    <Direction style={{ backgroundColor: colors.screen, paddingTop: insets.top }}>
      <ScreenHeader title={t('seller.applyTitle')} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: space.lg, paddingBottom: insets.bottom + space.xxl, gap: space.lg }}
        >
          {loading ? (
            <ActivityIndicator color={colors.brand} />
          ) : showForm ? (
            <SellerApplyForm
              previous={application ?? null}
              onDone={() => {
                setEditing(false);
                void load();
              }}
            />
          ) : (
            <View style={{ gap: space.lg }}>
              <SellerStatusCard rejectReason={application?.rejectReason} onApply={() => setEditing(true)} />
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Direction>
  );
}
