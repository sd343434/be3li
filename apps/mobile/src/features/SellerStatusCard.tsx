import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { AppText, Button, colors, Icon, radius, space, useAuth, useI18n } from '@be3li/mobile-kit';
import type { MessageKey, SellerStatus } from '@be3li/shared';

const COPY: Record<SellerStatus, { title: MessageKey; body?: MessageKey; bg: string; fg: string }> = {
  none: { title: 'seller.applyTitle', body: 'seller.applyIntro', bg: colors.bg, fg: colors.ink },
  pending: { title: 'seller.pendingTitle', body: 'seller.pendingBody', bg: colors.deliveryBg, fg: colors.deliveryText },
  approved: { title: 'seller.approvedTitle', body: 'seller.approvedBody', bg: '#D6F0EC', fg: colors.usedText },
  rejected: { title: 'seller.rejectedTitle', bg: '#FEF3F2', fg: colors.danger },
  suspended: { title: 'seller.suspendedTitle', body: 'seller.suspendedBody', bg: '#FEF3F2', fg: colors.danger },
};

/** Where the user stands on the way to becoming a seller, with the next step. */
export function SellerStatusCard({
  rejectReason,
  onApply,
}: {
  rejectReason?: string | null;
  /** Defaults to opening the application screen. */
  onApply?: () => void;
}) {
  const { t } = useI18n();
  const { user } = useAuth();
  const router = useRouter();
  if (!user || user.role === 'admin' || user.role === 'courier') return null;

  const copy = COPY[user.sellerStatus];
  const canApply = user.sellerStatus === 'none' || user.sellerStatus === 'rejected';

  return (
    <View testID="seller-status" style={{ backgroundColor: copy.bg, borderRadius: radius.card, padding: space.lg, gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Icon name="shield" size={22} color={copy.fg} />
        <AppText variant="title" style={{ color: copy.fg, fontSize: 18 }}>
          {t(copy.title)}
        </AppText>
      </View>
      {copy.body ? <AppText style={{ color: copy.fg, fontSize: 15 }}>{t(copy.body)}</AppText> : null}
      {user.sellerStatus === 'rejected' && rejectReason ? (
        <AppText style={{ color: copy.fg, fontSize: 15 }}>{t('seller.rejectedBody', { reason: rejectReason })}</AppText>
      ) : null}
      {canApply ? (
        <Button
          testID="apply-cta"
          variant={user.sellerStatus === 'none' ? 'brand' : 'ink'}
          label={t(user.sellerStatus === 'none' ? 'seller.applyCta' : 'seller.reapply')}
          onPress={onApply ?? (() => router.push('/seller'))}
        />
      ) : null}
    </View>
  );
}
