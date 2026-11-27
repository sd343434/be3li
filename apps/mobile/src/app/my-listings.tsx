import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { AppText, Button, colors, fonts, radius, space, useAuth, useI18n } from '@be3li/mobile-kit';
import { marketKey, type ListingCard as Card } from '@be3li/shared';
import { Badge } from '../features/ListingCard';
import { ListScreen } from '../features/ListScreen';
import { usePlatform } from '../features/platform';

/** إعلاناتي: the seller's own listings, including ones the admin team hid. */
export default function MyListingsScreen() {
  const { t } = useI18n();
  const { api, status } = useAuth();
  const { price } = usePlatform();
  const router = useRouter();
  const [items, setItems] = useState<Card[] | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);

  const load = useCallback(() => {
    if (status === 'signedIn') void api.listings.mine().then(setItems).catch(() => setItems([]));
  }, [api, status]);
  useFocusEffect(load);

  async function remove(id: string) {
    await api.listings.remove(id).catch(() => undefined);
    setConfirming(null);
    load();
  }

  return (
    <ListScreen title={t('mine.title')} loading={items === null} empty={items?.length === 0 ? t('mine.empty') : null}>
      {(items ?? []).map((item) => (
        <View key={item.id} testID="my-listing" style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, padding: space.md, gap: space.md }}>
          <Pressable accessibilityRole="link" onPress={() => router.push(`/listing/${item.id}`)} style={{ flexDirection: 'row', gap: space.md }}>
            <Image source={item.coverImageId ? { uri: api.mediaUrl(item.coverImageId) } : undefined} style={{ width: 76, height: 76, borderRadius: radius.button, backgroundColor: colors.bg }} />
            <View style={{ flex: 1, gap: 2 }}>
              <AppText numberOfLines={1} style={{ fontFamily: fonts.button, fontSize: 15 }}>{item.title}</AppText>
              <AppText style={{ fontFamily: fonts.heading, fontSize: 15, color: colors.brandText }}>{price(item.price)}</AppText>
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                <Badge label={t(marketKey(item.market))} tone={item.market} />
                {item.status === 'hidden' ? <Badge label={t('mine.hidden')} tone="danger" /> : null}
              </View>
            </View>
          </Pressable>
          {confirming === item.id ? (
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <View style={{ flex: 1 }}>
                <Button testID="confirm-delete" variant="ink" label={t('mine.deleteConfirm')} onPress={() => remove(item.id)} />
              </View>
              <View style={{ flex: 1 }}>
                <Button variant="outline" label={t('admin.cancel')} onPress={() => setConfirming(null)} />
              </View>
            </View>
          ) : (
            <Button testID="delete-listing" variant="text" label={t('mine.delete')} onPress={() => setConfirming(item.id)} />
          )}
        </View>
      ))}
    </ListScreen>
  );
}
