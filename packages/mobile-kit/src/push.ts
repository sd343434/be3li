import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import type { ApiClient } from '@be3li/shared';

let registered: string | null = null;

/**
 * Registers this phone for the signed-in account's push notifications.
 * Android gives a Firebase token directly. On iOS the system token is Apple's
 * own, which Firebase cannot send to, so iPhones are not registered here.
 * Any failure (no permission, no Firebase in this build) is silent: the
 * notifications still show inside the app.
 */
export async function registerForPush(api: ApiClient, locale: string): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    const current = await Notifications.getPermissionsAsync();
    const granted = current.granted || (await Notifications.requestPermissionsAsync()).granted;
    if (!granted) return;
    const token = (await Notifications.getDevicePushTokenAsync()).data;
    if (typeof token !== 'string' || !token) return;
    await api.devices.register(token, 'android', locale === 'en' ? 'en' : 'ar');
    registered = token;
  } catch {
    // Not available in this build.
  }
}

/** On sign-out: this phone stops receiving the account's notifications. */
export async function unregisterFromPush(api: ApiClient): Promise<void> {
  if (!registered) return;
  const token = registered;
  registered = null;
  await api.devices.remove(token).catch(() => undefined);
}
