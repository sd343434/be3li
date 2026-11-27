import { useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';
import { AppText, Icon, space, touch, useI18n } from '@be3li/mobile-kit';

/** Title bar with a back button, for screens opened on top of the tabs. */
export function ScreenHeader({ title }: { title: string }) {
  const router = useRouter();
  const { t, rtl } = useI18n();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.sm }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('admin.back')}
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/account'))}
        style={{ width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' }}
      >
        {/* The arrow points back against the reading direction. */}
        <View style={{ transform: [{ scaleX: rtl ? 1 : -1 }] }}>
          <Icon name="back" />
        </View>
      </Pressable>
      <AppText variant="title" accessibilityRole="header">
        {title}
      </AppText>
    </View>
  );
}
