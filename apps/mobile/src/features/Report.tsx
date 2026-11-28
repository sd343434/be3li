import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppText, Button, colors, Field, Icon, Notice, radius, space, useAuth, useI18n } from '@be3li/mobile-kit';
import { ApiClientError, errorKey, REPORT_REASONS, type MessageKey, type ReportReason, type ReportTarget } from '@be3li/shared';
import { Chips } from './Chips';

/** «بلّغ»: a quiet link that opens a short form — reason, optional details, send. */
export function ReportButton({ targetType, targetId, label }: { targetType: ReportTarget; targetId: string; label: MessageKey }) {
  const { t } = useI18n();
  const { api } = useAuth();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);

  async function send() {
    if (!reason) return;
    setBusy(true);
    setError(null);
    try {
      await api.reports.create({ targetType, targetId, reason, details });
      setSent(true);
      setOpen(false);
    } catch (e) {
      setError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');
    } finally {
      setBusy(false);
    }
  }

  if (sent) return <Notice tone="success" text={t('report.sent')} />;
  if (!open) {
    return (
      <Pressable testID="report-open" accessibilityRole="button" onPress={() => setOpen(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 44 }}>
        <Icon name="flag" size={18} color={colors.muted} />
        <AppText variant="muted" style={{ fontSize: 14, textDecorationLine: 'underline' }}>{t(label)}</AppText>
      </Pressable>
    );
  }
  return (
    <View testID="report-form" style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, padding: space.lg, gap: space.md }}>
      <AppText variant="label" style={{ fontSize: 15 }}>{t('report.reason')}</AppText>
      <Chips<ReportReason | null> wrap testID="report-reason" value={reason} onChange={setReason} options={REPORT_REASONS.map((r) => ({ value: r as ReportReason | null, label: t(`report.reason.${r}`) }))} />
      <Field testID="report-details" label={t('report.details')} value={details} onChangeText={setDetails} multiline maxLength={1000} style={{ minHeight: 80, paddingVertical: space.md, textAlignVertical: 'top' }} />
      {error ? <Notice text={t(error)} /> : null}
      <Button testID="report-send" variant="ink" label={t('report.send')} onPress={send} loading={busy} disabled={!reason || (reason === 'other' && details.trim().length < 5)} />
      <Button variant="text" label={t('admin.cancel')} onPress={() => setOpen(false)} />
    </View>
  );
}
