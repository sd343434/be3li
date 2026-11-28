import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, Text, View } from 'react-native';
import { AppText, colors, fonts, Icon, radius, space, useAuth, useI18n } from '@be3li/mobile-kit';
import type { ListingCard as Card, MessageKey } from '@be3li/shared';
import { Banners } from '../../features/Banners';
import { Chips } from '../../features/Chips';
import { Countdown } from '../../features/Countdown';
import { usePlatform } from '../../features/platform';

type Sort = 'ending' | 'newest' | 'bids';
const SORTS: { id: Sort; label: MessageKey }[] = [
  { id: 'ending', label: 'auction.sortEnding' },
  { id: 'newest', label: 'auction.sortNew' },
  { id: 'bids', label: 'auction.sortBids' },
];

/** «المزادات»: بنر الإدارة، ترتيب، وبعدها المزادات صفوف بدون إطار — صورة، عنوان، أعلى مزايدة، والعدّاد. */
export default function Auctions() {
  const { t } = useI18n();
  const { api } = useAuth();
  const { price } = usePlatform();
  const router = useRouter();
  const [items, setItems] = useState<Card[] | null>(null);
  const [sort, setSort] = useState<Sort>('ending');

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      void api.auctions
        .list()
        .catch(() => [])
        .then((list) => !cancelled && setItems(list));
      return () => {
        cancelled = true;
      };
    }, [api]),
  );

  const sorted = useMemo(() => {
    const list = [...(items ?? [])];
    if (sort === 'newest') list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    if (sort === 'bids') list.sort((a, b) => (b.auction?.bidCount ?? 0) - (a.auction?.bidCount ?? 0));
    return list; // the server already sends them ending soonest first
  }, [items, sort]);

  return (
    <FlatList
      data={sorted}
      keyExtractor={(item) => item.id}
      contentContainerStyle={{ paddingBottom: space.xl }}
      ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: colors.border, marginHorizontal: space.lg }} />}
      ListHeaderComponent={
        <View style={{ paddingTop: space.lg, paddingBottom: space.sm, gap: space.md }}>
          <View accessibilityRole="header" style={{ paddingHorizontal: space.lg }}>
            <AppText style={{ fontFamily: fonts.heading, fontSize: 30, lineHeight: 40 }}>{t('auction.explore1')}</AppText>
            <AppText style={{ fontFamily: fonts.heading, fontSize: 30, lineHeight: 40, color: colors.auction }}>{t('auction.explore2')}</AppText>
          </View>
          <Banners placement="auctions" />
          <View style={{ paddingHorizontal: space.lg }}>
            <Chips<Sort> testID="auction-sort" value={sort} onChange={setSort} options={SORTS.map((s) => ({ value: s.id, label: t(s.label) }))} />
          </View>
        </View>
      }
      ListEmptyComponent={
        items === null ? (
          <ActivityIndicator color={colors.auction} style={{ padding: space.xxl }} />
        ) : (
          <View testID="empty" style={{ alignItems: 'center', padding: space.xxl, gap: space.sm }}>
            <Icon name="auction" size={36} color={colors.auction} />
            <AppText variant="muted" style={{ textAlign: 'center' }}>{t('auction.empty')}</AppText>
          </View>
        )
      }
      renderItem={({ item }) => {
        const auction = item.auction;
        if (!auction) return null;
        const live = auction.status === 'live';
        return (
          <Pressable testID="auction-row" accessibilityRole="link" accessibilityLabel={item.title} onPress={() => router.push(`/auction/${auction.id}`)} style={{ flexDirection: 'row', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md }}>
            <Image source={item.coverImageId ? { uri: api.mediaUrl(item.coverImageId) } : undefined} style={{ width: 118, height: 118, borderRadius: radius.card, backgroundColor: colors.bg }} resizeMode="cover" />
            <View style={{ flex: 1, justifyContent: 'space-between', paddingVertical: 2 }}>
              <View style={{ gap: 2 }}>
                <AppText numberOfLines={2} style={{ fontFamily: fonts.button, fontSize: 16, lineHeight: 24 }}>{item.title}</AppText>
                <AppText variant="muted" style={{ fontSize: 12, lineHeight: 18 }}>
                  {`${item.city} · ${auction.bidCount > 0 ? t('auction.bidCount', { count: auction.bidCount }) : t('auction.noBids')}`}
                </AppText>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: space.sm }}>
                <View>
                  <Text style={{ fontFamily: fonts.text, fontSize: 11, color: colors.muted }}>{t(auction.currentBid ? 'auction.currentBid' : 'auction.startPrice')}</Text>
                  <Text style={{ fontFamily: fonts.heading, fontSize: 19, color: colors.auction }}>{price(item.price)}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={{ fontFamily: fonts.text, fontSize: 11, color: colors.muted }}>{t(live ? 'auction.endsIn' : 'auction.startsIn')}</Text>
                  <Countdown until={live ? auction.endsAt : auction.startsAt} style={{ fontSize: 14, color: colors.ink }} />
                </View>
              </View>
            </View>
          </Pressable>
        );
      }}
    />
  );
}
