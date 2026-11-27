import { View } from 'react-native';
import { AppText, fonts, space, useAuth, useI18n } from '@be3li/mobile-kit';
import { Be3liLogo } from '@be3li/ui/native';
import { ComingSoon } from '../../components/ComingSoon';

export default function Home() {
  const { t } = useI18n();
  const { user } = useAuth();
  return (
    <View style={{ flex: 1 }}>
      <View style={{ padding: space.lg, gap: space.sm, alignItems: 'flex-start' }}>
        <Be3liLogo size={30} fontFamily={fonts.heading} />
        {user?.name ? <AppText variant="muted">{t('account.hello', { name: user.name })}</AppText> : null}
      </View>
      <ComingSoon title="nav.home" icon="home" />
    </View>
  );
}
