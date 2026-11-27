import { useRouter } from 'expo-router';
import { useEffect, type ReactNode } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, colors, Direction, space, useAuth } from '@be3li/mobile-kit';
import { ScreenHeader } from './ScreenHeader';

/** A titled screen for signed-in users showing a list, its loading state, or an empty note. */
export function ListScreen({ title, loading, empty, children }: { title: string; loading: boolean; empty: string | null; children: ReactNode }) {
  const { status } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (status === 'signedOut') router.replace('/login');
  }, [status, router]);

  return (
    <Direction style={{ backgroundColor: colors.screen, paddingTop: insets.top }}>
      <ScreenHeader title={title} />
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: insets.bottom + space.xl, gap: space.md }}>
        {loading ? (
          <ActivityIndicator color={colors.brand} />
        ) : empty ? (
          <AppText testID="empty" variant="muted" style={{ textAlign: 'center', paddingTop: space.xxl }}>{empty}</AppText>
        ) : (
          <View style={{ gap: space.md }}>{children}</View>
        )}
      </ScrollView>
    </Direction>
  );
}
