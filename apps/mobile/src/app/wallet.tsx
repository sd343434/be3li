import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { AppText, Button, colors, Field, fonts, Notice, radius, space, useAuth, useI18n } from '@be3li/mobile-kit';
import { ApiClientError, errorKey, WALLET_TOPUP_MAX, WALLET_TOPUP_MIN, type MessageKey, type Wallet } from '@be3li/shared';
import { Chips } from '../features/Chips';
import { ListScreen } from '../features/ListScreen';
import { usePlatform } from '../features/platform';

const QUICK = ['5', '10', '20', '50'];

/** المحفظة: الرصيد، الشحن، والحركات. */
export default function WalletScreen() {
  const { t, locale } = useI18n();
  const { api, status, refreshUser } = useAuth();
  const { price } = usePlatform();
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [amount, setAmount] = useState('10');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (status === 'signedIn') void api.wallet.get().then(setWallet).catch(() => undefined);
    }, [api, status]),
  );

  async function topUp() {
    setBusy(true);
    setError(null);
    try {
      setWallet(await api.wallet.topUp(Number(amount)));
      await refreshUser();
    } catch (e) {
      setError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');
    } finally {
      setBusy(false);
    }
  }

  const value = Number(amount);
  const valid = Number.isFinite(value) && value >= WALLET_TOPUP_MIN && value <= WALLET_TOPUP_MAX;
  const time = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-u-nu-latn' : 'en', { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <ListScreen title={t('wallet.title')} loading={wallet === null} empty={null}>
      <View style={{ backgroundColor: colors.ink, borderRadius: radius.card, padding: space.xl, gap: 4 }}>
        <AppText style={{ color: '#D1D5DB', fontSize: 14 }}>{t('wallet.balance')}</AppText>
        <AppText testID="wallet-balance" style={{ fontFamily: fonts.heading, fontSize: 32, lineHeight: 44, color: colors.white }}>{price(wallet?.balance ?? '0')}</AppText>
        <AppText style={{ color: '#D1D5DB', fontSize: 13, lineHeight: 20 }}>{t('wallet.usesNote')}</AppText>
      </View>

      <View style={{ gap: space.md }}>
        <AppText variant="title" style={{ fontSize: 18 }}>{t('wallet.topUp')}</AppText>
        <Chips<string | null> wrap testID="topup-quick" value={QUICK.includes(amount) ? amount : null} onChange={(v) => v && setAmount(v)} options={QUICK.map((v) => ({ value: v as string | null, label: price(v) }))} />
        <Field testID="topup-amount" label={t('wallet.topUpAmount')} hint={t('wallet.topUpHint')} value={amount} onChangeText={(v) => setAmount(v.replace(/[^0-9.]/g, ''))} keyboardType="decimal-pad" ltr />
        {error ? <Notice text={t(error)} /> : null}
        <Button testID="topup" label={t('wallet.topUpButton', { amount: valid ? price(value) : '' })} onPress={topUp} loading={busy} disabled={!valid} />
        <AppText variant="muted" style={{ textAlign: 'center', fontSize: 12, lineHeight: 18 }}>{t('checkout.mockNote')}</AppText>
      </View>

      <AppText variant="title" style={{ fontSize: 18 }}>{t('wallet.history')}</AppText>
      {wallet && wallet.transactions.length === 0 ? <AppText variant="muted">{t('wallet.empty')}</AppText> : null}
      {wallet?.transactions.map((tx) => {
        const incoming = Number(tx.amount) > 0;
        return (
          <View key={tx.id} testID="wallet-tx" style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md, paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: colors.border }}>
            <View style={{ flex: 1 }}>
              <AppText style={{ fontFamily: fonts.button, fontSize: 15 }}>{t(`wallet.kind.${tx.kind}`, { number: tx.orderNumber ?? '' })}</AppText>
              {tx.note ? <AppText variant="muted" style={{ fontSize: 13 }}>{tx.note}</AppText> : null}
              <AppText variant="muted" style={{ fontSize: 12, lineHeight: 18 }}>{time.format(new Date(tx.createdAt))}</AppText>
            </View>
            <AppText style={{ fontFamily: fonts.heading, fontSize: 15, color: incoming ? colors.usedText : colors.ink }}>{`⁦${incoming ? '+' : '−'}${price(Math.abs(Number(tx.amount)))}⁩`}</AppText>
          </View>
        );
      })}
    </ListScreen>
  );
}
