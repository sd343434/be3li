import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Linking, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { colors, fonts, radius, space, useAuth, useI18n } from '@be3li/mobile-kit';
import type { Banner } from '@be3li/shared';

/**
 * The admin team's ad banners for the top of a section. With a category
 * chosen, that category's banners show (or the market's when it has none).
 * Renders nothing when there is no banner.
 */
export function Banners({ placement, categoryId }: { placement: 'home' | 'auctions'; categoryId?: string | null }) {
  const { t } = useI18n();
  const { api } = useAuth();
  const router = useRouter();
  const { width: windowWidth } = useWindowDimensions();
  const [banners, setBanners] = useState<Banner[]>([]);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void api
      .banners(placement, categoryId)
      .then((list) => !cancelled && (setBanners(list), setIndex(0)))
      .catch(() => !cancelled && setBanners([]));
    return () => {
      cancelled = true;
    };
  }, [api, placement, categoryId]);

  if (banners.length === 0) return null;
  const width = Math.min(windowWidth, 640) - space.lg * 2;
  const height = Math.round(width / 3);
  const open = (b: Banner) => {
    if (!b.linkUrl) return;
    if (b.linkUrl.startsWith('/')) router.push(b.linkUrl as never);
    else void Linking.openURL(b.linkUrl);
  };

  return (
    <View testID="banners" style={{ paddingHorizontal: space.lg, gap: 6 }}>
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={(e) => setIndex(Math.round(Math.abs(e.nativeEvent.contentOffset.x) / width))}
        scrollEventThrottle={32}
        style={{ borderRadius: radius.card }}
      >
        {banners.map((b) => (
          <Pressable key={b.id} testID="banner" accessibilityRole={b.linkUrl ? 'link' : 'image'} accessibilityLabel={b.title || t('banner.ad')} onPress={() => open(b)}>
            <Image source={{ uri: api.mediaUrl(b.imageId) }} style={{ width, height, backgroundColor: colors.bg }} resizeMode="cover" />
            <View style={{ position: 'absolute', top: 8, start: 8, backgroundColor: 'rgba(18,24,38,0.6)', borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 }}>
              <Text style={{ fontFamily: fonts.text, fontSize: 10, color: colors.white }}>{t('banner.ad')}</Text>
            </View>
          </Pressable>
        ))}
      </ScrollView>
      {banners.length > 1 ? (
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 5 }}>
          {banners.map((b, i) => (
            <View key={b.id} style={{ width: i === index ? 18 : 6, height: 6, borderRadius: 3, backgroundColor: i === index ? colors.brand : colors.border }} />
          ))}
        </View>
      ) : null}
    </View>
  );
}
