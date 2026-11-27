import { usePathname, useRouter, type Href } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, Icon, touch, useI18n, type IconName } from '@be3li/mobile-kit';
import type { MessageKey } from '@be3li/shared';

const TABS: { href: Href; path: string; label: MessageKey; icon: IconName }[] = [
  { href: '/', path: '/', label: 'nav.home', icon: 'home' },
  { href: '/reels', path: '/reels', label: 'nav.reels', icon: 'reels' },
  { href: '/add', path: '/add', label: 'nav.add', icon: 'plus' },
  { href: '/auctions', path: '/auctions', label: 'nav.auctions', icon: 'auction' },
  { href: '/account', path: '/account', label: 'nav.account', icon: 'account' },
];

/** Bottom bar: الرئيسية · ريلز · (+) · مزادات · حسابي. */
export function TabBar() {
  const { t } = useI18n();
  const pathname = usePathname();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <View
      accessibilityRole="tablist"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: colors.surface,
        borderTopWidth: 1,
        borderTopColor: colors.border,
        paddingTop: 8,
        paddingBottom: Math.max(insets.bottom, 8),
      }}
    >
      {TABS.map((tab) => {
        const active = pathname === tab.path;
        const isAdd = tab.icon === 'plus';
        return (
          <Pressable
            key={tab.path}
            accessibilityRole="tab"
            accessibilityLabel={t(tab.label)}
            accessibilityState={{ selected: active }}
            onPress={() => router.replace(tab.href)}
            style={{ flex: 1, minHeight: touch.min, alignItems: 'center', justifyContent: 'center', gap: 2 }}
          >
            {isAdd ? (
              <View
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: 18,
                  backgroundColor: colors.brand,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon name="plus" size={26} color={colors.ink} />
              </View>
            ) : (
              <>
                <Icon name={tab.icon} size={22} color={active ? colors.ink : colors.mutedSoft} />
                <Text
                  style={{
                    fontFamily: active ? fonts.heading : fonts.text,
                    fontSize: 12,
                    color: active ? colors.ink : colors.mutedSoft,
                  }}
                >
                  {t(tab.label)}
                </Text>
              </>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}
