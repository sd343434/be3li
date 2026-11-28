import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import { AppText, space, useAuth, useI18n } from '@be3li/mobile-kit';
import type { PaymentMethod } from '@be3li/shared';
import { Chips } from './Chips';
import { usePlatform } from './platform';

/** Card or wallet. The wallet shows its balance, and says so when it cannot cover the amount. */
export function PayMethod({ value, onChange, amount }: { value: PaymentMethod; onChange(method: PaymentMethod): void; amount: string | null }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const { price, cardEnabled } = usePlatform();
  const router = useRouter();
  const balance = user?.walletBalance ?? '0';
  // Without card payments the wallet is the only way to pay.
  useEffect(() => {
    if (!cardEnabled && value === 'card') onChange('wallet');
  }, [cardEnabled, value, onChange]);
  const short = value === 'wallet' && amount !== null && Number(balance) < Number(amount);
  if (!cardEnabled) {
    return (
      <View testID="pay-wallet-only" style={{ gap: space.xs }}>
        <AppText variant="label" style={{ fontSize: 15 }}>{`${t('pay.fromWallet')} · ${price(balance)}`}</AppText>
        <AppText variant="muted" style={{ fontSize: 13, lineHeight: 20 }}>{t('cliq.walletOnly')}</AppText>
        {short ? (
          <Pressable testID="go-topup" accessibilityRole="link" onPress={() => router.push('/wallet')} style={{ minHeight: 44, justifyContent: 'center' }}>
            <AppText style={{ textDecorationLine: 'underline', fontSize: 14 }}>{`${t('pay.walletShort')} — ${t('cliq.goWallet')}`}</AppText>
          </Pressable>
        ) : null}
      </View>
    );
  }
  return (
    <View style={{ gap: space.sm }}>
      <AppText variant="label" style={{ fontSize: 15 }}>{t('pay.method')}</AppText>
      <Chips<PaymentMethod>
        wrap
        testID="pay-method"
        value={value}
        onChange={onChange}
        options={[
          { value: 'card', label: t('pay.card') },
          { value: 'wallet', label: t('pay.wallet', { balance: price(balance) }) },
        ]}
      />
      {short ? <AppText testID="wallet-short" variant="muted" style={{ fontSize: 13 }}>{t('error.wallet_insufficient')}</AppText> : null}
    </View>
  );
}

/** True when the wallet is chosen but cannot cover the amount. */
export const walletShort = (method: PaymentMethod, balance: string | undefined, amount: string | null) =>
  method === 'wallet' && amount !== null && Number(balance ?? 0) < Number(amount);
