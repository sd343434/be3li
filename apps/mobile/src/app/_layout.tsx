import { ReadexPro_400Regular, ReadexPro_600SemiBold, ReadexPro_700Bold, useFonts } from '@expo-google-fonts/readex-pro';
import { Slot } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, colors, I18nProvider } from '@be3li/mobile-kit';

import { PlatformProvider } from '../features/platform';

const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000';

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({ ReadexPro_400Regular, ReadexPro_600SemiBold, ReadexPro_700Bold });

  // If the font fails to load, carry on with the system font rather than a blank screen.
  if (!fontsLoaded && !fontError) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.screen }}>
        <ActivityIndicator color={colors.brand} />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <I18nProvider>
        <AuthProvider app="mobile" baseUrl={API_URL}>
          <PlatformProvider>
            <StatusBar style="dark" />
            <Slot />
          </PlatformProvider>
        </AuthProvider>
      </I18nProvider>
    </SafeAreaProvider>
  );
}
