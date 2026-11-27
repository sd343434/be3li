import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { colors, fonts, Icon, radius, space, touch, useAuth, useI18n } from '@be3li/mobile-kit';
import type { CategoryNode } from '@be3li/shared';
import { Be3liLogo } from '@be3li/ui/native';
import { ComingSoon } from '../../components/ComingSoon';

export default function Home() {
  const { t, locale } = useI18n();
  const { api } = useAuth();
  const router = useRouter();
  const [unread, setUnread] = useState(0);
  const [categories, setCategories] = useState<CategoryNode[]>([]);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    void api.categories().then(setCategories).catch(() => undefined);
  }, [api]);

  useFocusEffect(
    useCallback(() => {
      void api.notifications.list().then((n) => setUnread(n.unread)).catch(() => undefined);
    }, [api]),
  );

  const chips = [{ id: null as string | null, name: t('common.all') }].concat(
    categories.map((c) => ({ id: c.id, name: locale === 'ar' ? c.nameAr : c.nameEn })),
  );

  return (
    <View style={{ flex: 1 }}>
      <View style={{ padding: space.lg, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Be3liLogo size={30} fontFamily={fonts.heading} />
        <Pressable
          testID="bell"
          accessibilityRole="button"
          accessibilityLabel={t('notif.title')}
          onPress={() => router.push('/notifications')}
          style={{
            width: touch.min,
            height: touch.min,
            borderRadius: radius.button,
            backgroundColor: colors.bg,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="bell" size={22} />
          {unread > 0 ? (
            <View
              testID="unread-badge"
              style={{
                position: 'absolute',
                top: -4,
                end: -4,
                minWidth: 20,
                height: 20,
                paddingHorizontal: 5,
                borderRadius: 10,
                backgroundColor: colors.brand,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ fontFamily: fonts.heading, fontSize: 11, color: colors.ink }}>{unread}</Text>
            </View>
          ) : null}
        </Pressable>
      </View>

      {/* شرائح التصنيفات — بتيجي من الخادم، فالإدارة بتعدّلها بدون تحديث للتطبيق. */}
      <View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: space.lg, gap: space.sm }}
        >
          {chips.map((chip) => {
            const active = chip.id === selected;
            return (
              <Pressable
                key={chip.id ?? 'all'}
                testID="category-chip"
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setSelected(chip.id)}
                style={{
                  minHeight: touch.min,
                  paddingHorizontal: space.lg,
                  borderRadius: radius.pill,
                  backgroundColor: active ? colors.ink : colors.bg,
                  justifyContent: 'center',
                }}
              >
                <Text style={{ fontFamily: fonts.button, fontSize: 14, color: active ? colors.white : colors.ink }}>
                  {chip.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <ComingSoon title="nav.home" icon="home" />
    </View>
  );
}
