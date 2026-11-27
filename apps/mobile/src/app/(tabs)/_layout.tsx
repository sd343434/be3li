import { Slot, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, Direction, useAuth } from '@be3li/mobile-kit';
import { TabBar } from '../../components/TabBar';

/** Signed-in area. Anyone without a session is sent to the login screen. */
export default function TabsLayout() {
  const { status } = useAuth();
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
      <View style={{ flex: 1, paddingTop: insets.top }}>
        <Slot />
      </View>
      <TabBar />
    </Direction>
  );
}
