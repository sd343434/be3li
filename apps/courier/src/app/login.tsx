import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LoginScreen, useAuth } from '@be3li/mobile-kit';

export default function Login() {
  const { status } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (status === 'signedIn') router.replace('/');
  }, [status, router]);

  return <LoginScreen variant="courier" topInset={insets.top} />;
}
