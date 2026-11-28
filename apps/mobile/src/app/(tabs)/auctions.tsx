import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, Text, View } from 'react-native';
import { AppText, colors, fonts, Icon, radius, space, useAuth, useI18n } from '@be3li/mobile-kit';
import type { ListingCard as Card, MessageKey } from '@be3li/shared';
import { Chips } from '../../features/Chips';
import { Countdown } from '../../features/Countdown';
import { ListingCard } from '../../features/ListingCard';
import { usePlatform } from '../../features/platform';

type Sort = 'ending' | 'newest' | 'bids';
const SORTS: { id: Sort; label: MessageKey }[] = [
  { id: 'ending', label: 'auction.sortEnding' },
  { id: 'newest', label: 'auction.sortNew' },
  { id: 'bids', label: 'auction.sortBids' },
];

/** «المزادات»: عنوان كبير، ترتيب، مزاد مميّز بالأعلى، وبعده باقي المزادات. */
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
  const [featured, ...rest] = sorted;

  const header = (
    <View style={{ paddingHorizontal: space.lg, paddingTop: space.lg, gap: space.md }}>
      <View accessibilityRole="header">
        <AppText style={{ fontFamily: fonts.heading, fontSize: 30, lineHeight: 40 }}>{t('auction.explore1')}</AppText>
        <AppText style={{ fontFamily: fonts.heading, fontSize: 30, lineHeight: 40, color: colors.auction }}>{t('auction.explore2')}</AppText>
      </View>
      <Chips<Sort> testID="auction-sort" value={sort} onChange={setSort} options={SORTS.map((s) => ({ value: s.id, label: t(s.label) }))} />
      {featured?.auction ? (
        <Pressable testID="auction-featured" accessibilityRole="link" accessibilityLabel={featured.title} onPress={() => router.push(`/auction/${featured.auction!.id}`)} style={{ borderRadius: radius.section, borderWidth: 1.5, borderColor: '#D9CCFA', backgroundColor: colors.surface, overflow: 'hidden' }}>
          <View style={{ aspectRatio: 1.15, backgroundColor: colors.bg }}>
            {featured.coverImageId ? <Image source={{ uri: api.mediaUrl(featured.coverImageId) }} style={{ width: '100%', height: '100%' }} resizeMode="cover" /> : null}
            <View style={{ position: 'absolute', top: space.md, start: space.md, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(18,24,38,0.82)', borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 }}>
              <Text style={{ fontFamily: fonts.text, fontSize: 12, color: colors.white }}>{t(featured.auction.status === 'live' ? 'auction.endsIn' : 'auction.startsIn')}</Text>
              <Countdown until={featured.auction.status === 'live' ? featured.auction.endsAt : featured.auction.startsAt} style={{ fontSize: 13, color: colors.white }} />
            </View>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg }}>
            <View style={{ flex: 1, gap: 2 }}>
              <AppText numberOfLines={1} style={{ fontFamily: fonts.heading, fontSize: 18 }}>{featured.title}</AppText>
              <AppText variant="muted" style={{ fontSize: 13 }}>{featured.auction.bidCount > 0 ? t('auction.bidCount', { count: featured.auction.bidCount }) : t('auction.noBids')}</AppText>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: '#F3EEFF', borderRadius: radius.card, paddingHorizontal: space.md, paddingVertical: space.sm }}>
              <Icon name="auction" size={20} color={colors.auction} />
              <View>
                <Text style={{ fontFamily: fonts.text, fontSize: 11, color: colors.auction }}>{t(featured.auction.currentBid ? 'auction.currentBid' : 'auction.startPrice')}</Text>
                <Text style={{ fontFamily: fonts.heading, fontSize: 16, color: colors.auction }}>{price(featured.price)}</Text>
              </View>
            </View>
          </View>
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <FlatList
      data={rest}
      keyExtractor={(item) => item.id}
      numColumns={2}
      columnWrapperStyle={{ gap: space.md, paddingHorizontal: space.lg }}
      contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
      ListHeaderComponent={header}
      ListEmptyComponent={
        items === null ? (
          <ActivityIndicator color={colors.auction} style={{ padding: space.xxl }} />
        ) : featured ? undefined : (
          <View testID="empty" style={{ alignItems: 'center', padding: space.xxl, gap: space.sm }}>
            <Icon name="auction" size={36} color={colors.auction} />
            <AppText variant="muted" style={{ textAlign: 'center' }}>{t('auction.empty')}</AppText>
          </View>
        )
      }
      renderItem={({ item, index }) => (
        <>
          <ListingCard listing={item} />
          {index === rest.length - 1 && rest.length % 2 === 1 ? <View style={{ flex: 1 }} /> : null}
        </>
      )}
    />
  );
}
