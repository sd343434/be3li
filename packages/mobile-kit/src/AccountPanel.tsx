import { useState } from 'react';
import { View } from 'react-native';
import { ApiClientError, errorKey, roleKey, sellerStatusKey, type MessageKey } from '@be3li/shared';
import { useAuth } from './auth';
import { AppText, Button, Field, LanguageToggle, Notice } from './components';
import { useI18n } from './i18n';
import { colors, radius, space } from './theme';

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md, paddingVertical: space.sm }}>
      <AppText variant="muted">{label}</AppText>
      <AppText variant="label">{value}</AppText>
    </View>
  );
}

/** Profile card: name, language, account type, sign out. */
export function AccountPanel({ showSellerStatus = true }: { showSellerStatus?: boolean }) {
  const { t, locale } = useI18n();
  const { user, api, setUser, signOut } = useAuth();
  const [name, setName] = useState(user?.name ?? '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ key: MessageKey; tone: 'error' | 'success' } | null>(null);

  if (!user) return null;

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      setUser(await api.updateMe({ name: name.trim(), locale }));
      setMessage({ key: 'account.saved', tone: 'success' });
    } catch (e) {
      setMessage({ key: e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error', tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: space.lg }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <AppText variant="heading" accessibilityRole="header">
          {t('account.title')}
        </AppText>
        <LanguageToggle />
      </View>

      <View style={{ backgroundColor: colors.bg, borderRadius: radius.card, padding: space.lg }}>
        <Row label={t('account.phone')} value={`⁦${user.phone}⁩`} />
        <Row label={t('account.role')} value={t(roleKey(user.role))} />
        {showSellerStatus ? (
          <Row label={t('account.sellerStatus')} value={t(sellerStatusKey(user.sellerStatus))} />
        ) : null}
      </View>

      <Field
        testID="name"
        label={t('account.name')}
        placeholder={t('account.namePlaceholder')}
        value={name}
        onChangeText={setName}
        maxLength={60}
      />
      {message ? <Notice text={t(message.key)} tone={message.tone} /> : null}
      <Button
        testID="save"
        variant="ink"
        label={t('account.save')}
        onPress={save}
        loading={busy}
        disabled={name.trim().length < 2}
      />
      <Button testID="logout" variant="outline" label={t('auth.logout')} onPress={signOut} />
    </View>
  );
}
