import { View } from 'react-native';
import { AppText, colors, Icon, space, useI18n, type IconName } from '@be3li/mobile-kit';
import type { MessageKey } from '@be3li/shared';

/** Placeholder for a section that a later phase delivers. */
export function ComingSoon({ title, icon }: { title: MessageKey; icon: IconName }) {
  const { t } = useI18n();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, gap: space.md }}>
      <Icon name={icon} size={40} color={colors.mutedSoft} />
      <AppText variant="title" style={{ textAlign: 'center' }}>
        {t(title)}
      </AppText>
      <AppText variant="muted" style={{ textAlign: 'center' }}>
        {t('common.soonBody')}
      </AppText>
    </View>
  );
}
