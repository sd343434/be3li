import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { ApiClientError, errorKey, type MessageKey } from '@be3li/shared';
import { Be3liAppIcon, Be3liLogo } from '@be3li/ui/native';
import { useAuth } from './auth';
import { AppText, Button, Direction, Field, LanguageToggle, Notice } from './components';
import { useI18n } from './i18n';
import { colors, fonts, space } from './theme';

interface Props {
  /** `courier` shows the delivery app's identity and its sign-in note. */
  variant: 'buyer' | 'courier';
  topInset?: number;
}

/** Phone number → 6-digit code. Shared by the be3li app and the courier app. */
export function LoginScreen({ variant, topInset = 0 }: Props) {
  const { t, locale } = useI18n();
  const { api, verifyOtp } = useAuth();

  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [phone, setPhone] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState<string | null>(null);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);

  const waitSeconds = Math.max(0, Math.ceil((resendAt - now) / 1000));

  useEffect(() => {
    if (step !== 'code' || waitSeconds === 0) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [step, waitSeconds]);

  function fail(e: unknown) {
    if (e instanceof ApiClientError) {
      setError(errorKey(e.code));
      if (e.retryAfterSeconds) {
        setNow(Date.now());
        setResendAt(Date.now() + e.retryAfterSeconds * 1000);
      }
    } else {
      setError('error.internal_error');
    }
  }

  async function sendCode() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await api.requestOtp(phone);
      setSentTo(result.phone);
      setDevCode(result.devCode ?? null);
      setCode('');
      setNow(Date.now());
      setResendAt(Date.now() + result.resendInSeconds * 1000);
      setStep('code');
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  async function verify() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await verifyOtp(sentTo, code, locale);
    } catch (e) {
      fail(e);
      setBusy(false);
    }
  }

  return (
    <Direction style={{ backgroundColor: colors.screen }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            flexGrow: 1,
            padding: space.xl,
            paddingTop: topInset + space.lg,
            gap: space.xl,
            width: '100%',
            maxWidth: 480,
            alignSelf: 'center',
          }}
        >
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
            <LanguageToggle />
          </View>

          <View style={{ alignItems: 'center', gap: space.md, paddingVertical: space.xl }}>
            {variant === 'courier' ? (
              <>
                <Be3liAppIcon variant="courier" size={84} />
                <AppText variant="title">{t('brand.courier')}</AppText>
              </>
            ) : (
              <>
                <Be3liLogo size={52} fontFamily={fonts.heading} />
                <AppText variant="muted" style={{ textAlign: 'center' }}>
                  {t('brand.tagline')}
                </AppText>
              </>
            )}
          </View>

          {step === 'phone' ? (
            <View style={{ gap: space.lg }}>
              <View style={{ gap: space.xs }}>
                <AppText variant="heading" accessibilityRole="header">
                  {t('auth.title')}
                </AppText>
                <AppText variant="muted">
                  {variant === 'courier' ? t('auth.courierOnly') : t('auth.subtitle')}
                </AppText>
              </View>
              <Field
                testID="phone"
                label={t('auth.phone')}
                hint={t('auth.phoneHint')}
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
                textContentType="telephoneNumber"
                autoComplete="tel"
                placeholder="+"
                ltr
                returnKeyType="send"
                onSubmitEditing={sendCode}
              />
              {error ? <Notice text={t(error)} /> : null}
              <Button
                testID="send-code"
                label={t('auth.sendCode')}
                onPress={sendCode}
                loading={busy}
                disabled={phone.trim().length < 6}
              />
            </View>
          ) : (
            <View style={{ gap: space.lg }}>
              <View style={{ gap: space.xs }}>
                <AppText variant="heading" accessibilityRole="header">
                  {t('auth.codeTitle')}
                </AppText>
                <AppText variant="muted">{t('auth.codeSubtitle', { phone: `⁦${sentTo}⁩` })}</AppText>
              </View>
              {devCode ? <Notice tone="info" text={t('auth.devCode', { code: devCode })} /> : null}
              <Field
                testID="code"
                label={t('auth.code')}
                value={code}
                onChangeText={(v) => setCode(v.replace(/[^0-9٠-٩۰-۹]/g, '').slice(0, 6))}
                keyboardType="number-pad"
                textContentType="oneTimeCode"
                autoComplete="one-time-code"
                maxLength={6}
                autoFocus
                ltr
                style={{ fontFamily: fonts.heading, fontSize: 24, letterSpacing: 8, textAlign: 'center' }}
                returnKeyType="done"
                onSubmitEditing={verify}
              />
              {error ? <Notice text={t(error)} /> : null}
              <Button
                testID="verify"
                label={t('auth.verify')}
                onPress={verify}
                loading={busy}
                disabled={code.length !== 6}
              />
              {waitSeconds > 0 ? (
                <AppText variant="muted" style={{ textAlign: 'center', fontSize: 14 }}>
                  {t('auth.resendIn', { seconds: waitSeconds })}
                </AppText>
              ) : (
                <Button variant="text" label={t('auth.resend')} onPress={sendCode} />
              )}
              <Button
                variant="text"
                label={t('auth.changePhone')}
                onPress={() => {
                  setStep('phone');
                  setError(null);
                }}
              />
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Direction>
  );
}
