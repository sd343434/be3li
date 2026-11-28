import { useRouter } from 'expo-router';
import { Image, Pressable, Text, View } from 'react-native';
import { AppText, colors, fonts, Icon, radius, space, useAuth, useI18n } from '@be3li/mobile-kit';
import { marketKey, type ListingCard as Card } from '@be3li/shared';
import { Countdown } from './Countdown';
import { usePlatform } from './platform';

/** Small pill on a card or page: market, delivery, status. */
export function Badge({ label, tone }: { label: string; tone: 'new' | 'used' | 'delivery' | 'muted' | 'danger' }) {
  const palette = {
    new: { bg: colors.brand, fg: colors.ink },
    used: { bg: colors.usedBadge, fg: colors.white },
    delivery: { bg: colors.deliveryBg, fg: colors.deliveryText },
    muted: { bg: '#F3F4F6', fg: colors.ink },
    danger: { bg: '#FEF3F2', fg: colors.danger },
  }[tone];
  return (
    <View style={{ backgroundColor: palette.bg, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3, alignSelf: 'flex-start' }}>
      <Text style={{ fontFamily: fonts.button, fontSize: 12, color: palette.fg }}>{label}</Text>
    </View>
  );
}

/** One tile of the two-column grid. */
export function ListingCard({ listing }: { listing: Card }) {
  const { t } = useI18n();
  const { api, status } = useAuth();
  const { price, isFavorite, toggleFavorite } = usePlatform();
  const router = useRouter();
  const favorite = isFavorite(listing.id);
  const auction = listing.auction;

  return (
    <Pressable
      testID="listing-card"
      accessibilityRole="link"
      accessibilityLabel={listing.title}
      onPress={() => router.push(auction ? `/auction/${auction.id}` : `/listing/${listing.id}`)}
      style={{ flex: 1, backgroundColor: colors.surface, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' }}
    >
      <View style={{ aspectRatio: 1, backgroundColor: colors.bg }}>
        {listing.coverImageId ? (
          <Image source={{ uri: api.mediaUrl(listing.coverImageId) }} style={{ width: '100%', height: '100%' }} resizeMode="cover" accessibilityIgnoresInvertColors />
        ) : null}
        <View style={{ position: 'absolute', top: space.sm, start: space.sm, gap: 4 }}>
          <Badge label={t(marketKey(listing.market))} tone={listing.market} />
          {listing.listingType === 'reel' ? (
            <View testID="reel-badge" style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.ink, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3, alignSelf: 'flex-start' }}>
              <Icon name="reels" size={12} color={colors.white} />
              <Text style={{ fontFamily: fonts.button, fontSize: 12, color: colors.white }}>{t('reels.badge')}</Text>
            </View>
          ) : null}
          {auction ? (
            <View testID="auction-badge" style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.auction, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3, alignSelf: 'flex-start' }}>
              <Icon name="auction" size={12} color={colors.white} />
              <Text style={{ fontFamily: fonts.button, fontSize: 12, color: colors.white }}>{t('auction.badge')}</Text>
            </View>
          ) : null}
        </View>
        {auction && (auction.status === 'live' || auction.status === 'scheduled') ? (
          <View style={{ position: 'absolute', bottom: space.sm, start: space.sm, end: space.sm, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: 'rgba(18,24,38,0.82)', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 }}>
            <Text style={{ fontFamily: fonts.text, fontSize: 11, color: colors.white }}>{t(auction.status === 'live' ? 'auction.endsIn' : 'auction.startsIn')}</Text>
            <Countdown until={auction.status === 'live' ? auction.endsAt : auction.startsAt} style={{ fontSize: 12, color: colors.white }} />
          </View>
        ) : null}
        <Pressable
          testID="card-heart"
          accessibilityRole="button"
          accessibilityLabel={t(favorite ? 'listing.unfavorite' : 'listing.favorite')}
          accessibilityState={{ selected: favorite }}
          hitSlop={8}
          onPress={() => (status === 'signedIn' ? void toggleFavorite(listing.id) : router.push('/login'))}
          style={{ position: 'absolute', top: space.sm, end: space.sm, width: 36, height: 36, borderRadius: 18, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="heart" size={20} color={favorite ? colors.brand : colors.ink} fill={favorite ? colors.brand : 'none'} />
        </Pressable>
      </View>
      <View style={{ padding: space.md, gap: 2 }}>
        <AppText numberOfLines={1} style={{ fontFamily: fonts.button, fontSize: 14, lineHeight: 22 }}>
          {listing.title}
        </AppText>
        <AppText style={{ fontFamily: fonts.heading, fontSize: 15, lineHeight: 24, color: auction ? colors.auction : colors.brandText }}>{price(listing.price)}</AppText>
        <AppText numberOfLines={1} variant="muted" style={{ fontSize: 12, lineHeight: 18 }}>
          {auction ? (auction.bidCount > 0 ? t('auction.bidCount', { count: auction.bidCount }) : t('auction.startPrice')) : listing.city}
        </AppText>
      </View>
    </Pressable>
  );
}
