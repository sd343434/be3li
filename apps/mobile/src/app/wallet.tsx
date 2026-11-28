import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { AppText, Button, colors, Field, fonts, Icon, Notice, radius, space, useAuth, useI18n } from '@be3li/mobile-kit';
import { ApiClientError, errorKey, WALLET_TOPUP_MAX, WALLET_TOPUP_MIN, UPLOAD_MAX_BYTES, type MessageKey, type TopUpRequest, type Wallet } from '@be3li/shared';
import { Chips } from '../features/Chips';
import { ListScreen } from '../features/ListScreen';
import { usePlatform } from '../features/platform';

const QUICK = ['5', '10', '20', '50'];

/** المحفظة: الرصيد، الشحن، والحركات. */
export default function WalletScreen() {
  const { t, locale } = useI18n();
  const { api, status, refreshUser } = useAuth();
  const { price, cardEnabled, cliqAlias, cliqName } = usePlatform();
  const [requests, setRequests] = useState<TopUpRequest[]>([]);
  const [receipt, setReceipt] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [copied, setCopied] = useState(false);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [amount, setAmount] = useState('10');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (status !== 'signedIn') return;
      void api.wallet.get().then(setWallet).catch(() => undefined);
      void api.wallet.topUpRequests().then(setRequests).catch(() => undefined);
      // An approved transfer shows in the balance on the account screen too.
      void refreshUser();
    }, [api, status, refreshUser]),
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

  async function attachReceipt() {
    setError(null);
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    if (result.canceled) return;
    const asset = result.assets[0];
    if (asset.fileSize && asset.fileSize > UPLOAD_MAX_BYTES) return setError('error.upload_too_large');
    setBusy(true);
    try {
      setReceipt((await api.wallet.uploadReceipt(asset.file ?? { uri: asset.uri, name: asset.fileName ?? 'receipt.jpg', type: asset.mimeType ?? 'image/jpeg' })).id);
    } catch (e) {
      setError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');
    } finally {
      setBusy(false);
    }
  }

  async function sendRequest() {
    if (!receipt) return;
    setBusy(true);
    setError(null);
    try {
      const created = await api.wallet.requestTopUp(Number(amount), receipt);
      setRequests((current) => [created, ...current]);
      setReceipt(null);
      setSent(true);
    } catch (e) {
      setError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');
    } finally {
      setBusy(false);
    }
  }

  async function copyAlias() {
    try {
      if (Platform.OS === 'web') await globalThis.navigator?.clipboard?.writeText(cliqAlias);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* copying is a convenience */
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

      {cardEnabled ? (
      <View style={{ gap: space.md }}>
        <AppText variant="title" style={{ fontSize: 18 }}>{t('wallet.topUp')}</AppText>
        <Chips<string | null> wrap testID="topup-quick" value={QUICK.includes(amount) ? amount : null} onChange={(v) => v && setAmount(v)} options={QUICK.map((v) => ({ value: v as string | null, label: price(v) }))} />
        <Field testID="topup-amount" label={t('wallet.topUpAmount')} hint={t('wallet.topUpHint')} value={amount} onChangeText={(v) => setAmount(v.replace(/[^0-9.]/g, ''))} keyboardType="decimal-pad" ltr />
        {error ? <Notice text={t(error)} /> : null}
        <Button testID="topup" label={t('wallet.topUpButton', { amount: valid ? price(value) : '' })} onPress={topUp} loading={busy} disabled={!valid} />
        <AppText variant="muted" style={{ textAlign: 'center', fontSize: 12, lineHeight: 18 }}>{t('checkout.mockNote')}</AppText>
      </View>
      ) : (
        <View testID="cliq" style={{ gap: space.md }}>
          <AppText variant="title" style={{ fontSize: 18 }}>{t('cliq.title')}</AppText>
          {cliqAlias ? (
            <>
              <AppText>{t('cliq.step1')}</AppText>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.card, backgroundColor: colors.bg }}>
                <View style={{ flex: 1 }}>
                  <AppText testID="cliq-alias" style={{ fontFamily: fonts.heading, fontSize: 20, writingDirection: 'ltr', textAlign: 'left' }}>{cliqAlias}</AppText>
                  {cliqName ? <AppText variant="muted" style={{ fontSize: 13 }}>{cliqName}</AppText> : null}
                </View>
                <Pressable testID="cliq-copy" accessibilityRole="button" onPress={copyAlias} style={{ minHeight: 44, paddingHorizontal: space.lg, borderRadius: radius.pill, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}>
                  <AppText style={{ fontFamily: fonts.button, fontSize: 14, color: colors.white }}>{t(copied ? 'cliq.copied' : 'cliq.copy')}</AppText>
                </Pressable>
              </View>
              <AppText>{t('cliq.step2')}</AppText>
              <Chips<string | null> wrap testID="topup-quick" value={QUICK.includes(amount) ? amount : null} onChange={(v) => v && setAmount(v)} options={QUICK.map((v) => ({ value: v as string | null, label: price(v) }))} />
              <Field testID="topup-amount" label={t('cliq.amount')} hint={t('wallet.topUpHint')} value={amount} onChangeText={(v) => setAmount(v.replace(/[^0-9.]/g, ''))} keyboardType="decimal-pad" ltr />
              <Pressable testID="cliq-receipt" accessibilityRole="button" disabled={busy} onPress={attachReceipt} style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, borderRadius: radius.button, borderWidth: 1.5, borderStyle: receipt ? 'solid' : 'dashed', borderColor: receipt ? colors.used : colors.mutedSoft }}>
                <Icon name={receipt ? 'check' : 'image'} color={receipt ? colors.usedText : colors.muted} />
                <AppText style={{ fontFamily: fonts.button, fontSize: 15, color: receipt ? colors.usedText : colors.ink }}>{t(receipt ? 'cliq.receiptReady' : 'cliq.receipt')}</AppText>
              </Pressable>
              <AppText variant="muted" style={{ fontSize: 13, lineHeight: 20 }}>{t('cliq.step3')}</AppText>
              {error ? <Notice text={t(error)} /> : null}
              {sent ? <Notice tone="success" text={t('cliq.sent')} /> : null}
              <Button testID="cliq-send" label={t('cliq.send')} onPress={sendRequest} loading={busy} disabled={!valid || !receipt} />
            </>
          ) : (
            <Notice tone="info" text={t('cliq.notSet')} />
          )}
        </View>
      )}

      {requests.length > 0 ? (
        <View style={{ gap: space.xs }}>
          <AppText variant="title" style={{ fontSize: 18 }}>{t('cliq.requests')}</AppText>
          {requests.map((r) => (
            <View key={r.id} testID="topup-request" style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md, paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: colors.border }}>
              <View style={{ flex: 1 }}>
                <AppText style={{ fontFamily: fonts.button, fontSize: 15, color: r.status === 'approved' ? colors.usedText : r.status === 'rejected' ? colors.danger : colors.ink }}>{t(`cliq.status.${r.status}`)}</AppText>
                {r.note ? <AppText variant="muted" style={{ fontSize: 13 }}>{r.note}</AppText> : null}
                <AppText variant="muted" style={{ fontSize: 12, lineHeight: 18 }}>{time.format(new Date(r.createdAt))}</AppText>
              </View>
              <AppText style={{ fontFamily: fonts.heading, fontSize: 15 }}>{price(r.credited ?? r.amount)}</AppText>
            </View>
          ))}
        </View>
      ) : null}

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
