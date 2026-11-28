import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Linking, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, Button, colors, Direction, fonts, Icon, Notice, radius, space, touch, useAuth, useI18n } from '@be3li/mobile-kit';
import { ApiClientError, conditionKey, errorKey, marketKey, type Listing, type MessageKey } from '@be3li/shared';
import { Badge } from '../../features/ListingCard';
import { ReportButton } from '../../features/Report';
import { RatingLine } from '../../features/Stars';
import { ReelVideo } from '../../features/ReelVideo';
import { usePlatform } from '../../features/platform';

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md, paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: colors.border }}>
      <AppText variant="muted">{label}</AppText>
      <AppText variant="label" style={{ flexShrink: 1 }}>{value}</AppText>
    </View>
  );
}

/** صفحة المنتج: معرض الصور، السعر، الحالة، الوصف، البائع. */
export default function ListingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, locale, rtl } = useI18n();
  const { api, status, user } = useAuth();
  const { price, isFavorite, toggleFavorite, refreshCart, setCheckoutItems } = usePlatform();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const width = Math.min(windowWidth, 640);
  const [listing, setListing] = useState<Listing | null | undefined>(undefined);
  const [photo, setPhoto] = useState(0);
  const [inCart, setInCart] = useState(false);
  const [cartError, setCartError] = useState<MessageKey | null>(null);

  useEffect(() => {
    let cancelled = false;
    void api.listings
      .get(id)
      .catch(() => null)
      .then((l) => !cancelled && setListing(l));
    return () => {
      cancelled = true;
    };
  }, [api, id, status]);

  // An auction has its own page, with bidding.
  const auctionId = listing?.auction?.id;
  useEffect(() => {
    if (auctionId) router.replace(`/auction/${auctionId}`);
  }, [auctionId, router]);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const round = { width: touch.min, height: touch.min, borderRadius: touch.min / 2, backgroundColor: colors.white, alignItems: 'center' as const, justifyContent: 'center' as const };

  if (listing === undefined || auctionId) {
    return (
      <Direction style={{ backgroundColor: colors.screen, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.brand} />
      </Direction>
    );
  }
  if (listing === null) {
    return (
      <Direction style={{ backgroundColor: colors.screen, paddingTop: insets.top + space.xl, padding: space.xl, gap: space.lg }}>
        <AppText variant="title" style={{ textAlign: 'center' }}>{t('listing.notFound')}</AppText>
        <Button variant="outline" label={t('nav.home')} onPress={() => router.replace('/')} />
      </Direction>
    );
  }

  const favorite = isFavorite(listing.id);
  const mine = user?.id === listing.seller.id;

  async function addToCart() {
    if (status !== 'signedIn') return router.push('/login');
    setCartError(null);
    try {
      await api.cart.set(listing!.id, 1);
      setInCart(true);
      await refreshCart();
    } catch (e) {
      setCartError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');
    }
  }

  async function messageSeller() {
    if (status !== 'signedIn') return router.push('/login');
    try {
      router.push(`/chat/${(await api.chats.start(listing!.id)).id}`);
    } catch (e) {
      setCartError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');
    }
  }

  function buyNow() {
    if (status !== 'signedIn') return router.push('/login');
    setCheckoutItems([{ listingId: listing!.id, quantity: 1 }]);
    router.push('/checkout');
  }
  const name = (c: { nameAr: string; nameEn: string }) => (locale === 'ar' ? c.nameAr : c.nameEn);

  return (
    <Direction style={{ backgroundColor: colors.screen }}>
      <ScrollView contentContainerStyle={{ paddingBottom: space.xl, width: '100%', maxWidth: 640, alignSelf: 'center' }}>
        <View>
          {listing.videoId ? (
            <View testID="listing-video" style={{ width, height: Math.min(width * (16 / 9), 560), overflow: 'hidden', backgroundColor: '#000' }}>
              <ReelVideo uri={api.mediaUrl(listing.videoId)} coverUri={listing.coverImageId ? api.mediaUrl(listing.coverImageId) : undefined} active muted controls />
            </View>
          ) : (
            <ScrollView
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              onScroll={(e) => setPhoto(Math.round(Math.abs(e.nativeEvent.contentOffset.x) / width))}
              scrollEventThrottle={32}
            >
              {listing.imageIds.map((imageId, index) => (
                <Image
                  key={imageId}
                  testID="gallery-photo"
                  source={{ uri: api.mediaUrl(imageId) }}
                  accessibilityLabel={t('listing.photoOf', { n: index + 1, total: listing.imageIds.length })}
                  style={{ width, height: width, backgroundColor: colors.bg }}
                  resizeMode="cover"
                />
              ))}
            </ScrollView>
          )}
          {!listing.videoId && listing.imageIds.length > 1 ? (
            <View style={{ position: 'absolute', bottom: space.md, alignSelf: 'center', backgroundColor: 'rgba(18,24,38,0.7)', borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 4 }}>
              <AppText style={{ color: colors.white, fontSize: 12, lineHeight: 18, fontFamily: fonts.button }}>{`\u2066${photo + 1} / ${listing.imageIds.length}\u2069`}</AppText>
            </View>
          ) : null}
          {listing.isRealEstate ? (
            <View testID="views-pill" style={{ position: 'absolute', bottom: space.md, start: space.md, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.white, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 6 }}>
              <Icon name="search" size={16} color={colors.ink} />
              <AppText style={{ fontFamily: fonts.button, fontSize: 13 }}>{t('dashb.viewsCount', { count: listing.viewCount })}</AppText>
            </View>
          ) : null}
          <View style={{ position: 'absolute', top: insets.top + space.sm, start: space.md, end: space.md, flexDirection: 'row', justifyContent: 'space-between' }}>
            <Pressable accessibilityRole="button" accessibilityLabel={t('admin.back')} onPress={back} style={round}>
              <View style={{ transform: [{ scaleX: rtl ? 1 : -1 }] }}>
                <Icon name="back" />
              </View>
            </Pressable>
            <Pressable
              testID="heart"
              accessibilityRole="button"
              accessibilityLabel={t(favorite ? 'listing.unfavorite' : 'listing.favorite')}
              accessibilityState={{ selected: favorite }}
              onPress={() => (status === 'signedIn' ? void toggleFavorite(listing.id) : router.push('/login'))}
              style={round}
            >
              <Icon name="heart" color={favorite ? colors.brand : colors.ink} fill={favorite ? colors.brand : 'none'} />
            </Pressable>
          </View>
        </View>

        <View style={{ padding: space.lg, gap: space.lg }}>
          {listing.status === 'hidden' ? <Notice text={t('listing.hiddenByAdmin', { reason: listing.hiddenReason ?? '' })} /> : null}

          <View style={{ gap: space.sm }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              <Badge label={t(marketKey(listing.market))} tone={listing.market} />
              {listing.deliveryEnabled ? <Badge label={t('listing.badgeDelivery')} tone="delivery" /> : null}
              {listing.isRealEstate ? <Badge label={t('listing.badgeRealEstate')} tone="muted" /> : null}
            </View>
            <View style={listing.isRealEstate ? { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: space.md } : undefined}>
              <AppText variant="heading" accessibilityRole="header" style={{ fontSize: listing.isRealEstate ? 20 : 24, lineHeight: listing.isRealEstate ? 32 : 36, flexShrink: 1 }}>
                {listing.title}
              </AppText>
              <AppText testID="listing-price" style={{ fontFamily: fonts.heading, fontSize: listing.isRealEstate ? 20 : 24, lineHeight: listing.isRealEstate ? 32 : 36, color: colors.brandText }}>
                {price(listing.price)}
              </AppText>
            </View>
            {listing.isRealEstate ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name="pin" size={18} color={colors.used} />
                <AppText variant="muted">{listing.city}</AppText>
              </View>
            ) : null}
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.bg, borderRadius: radius.card, padding: space.lg }}>
            <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' }}>
              <AppText style={{ fontFamily: fonts.heading, fontSize: 18, color: colors.ink }}>{listing.seller.businessName.trim().charAt(0)}</AppText>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <AppText variant="label" style={{ fontSize: 16 }}>{listing.seller.businessName}</AppText>
              {listing.seller.verified ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Icon name="shield" size={16} color={colors.usedText} />
                  <AppText style={{ fontSize: 13, lineHeight: 20, color: colors.usedText }}>{t('listing.verified')}</AppText>
                </View>
              ) : null}
              <RatingLine rating={listing.seller.rating} count={listing.seller.ratingCount} />
            </View>
            {mine ? null : (
              <Pressable testID="message-seller" accessibilityRole="button" accessibilityLabel={t('chat.withSeller')} onPress={messageSeller} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.md, borderRadius: radius.pill, backgroundColor: colors.ink }}>
                <Icon name="chat" size={18} color={colors.white} />
                <AppText style={{ fontFamily: fonts.button, fontSize: 13, color: colors.white }}>{t('chat.withSeller')}</AppText>
              </Pressable>
            )}
          </View>

          {listing.isRealEstate ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
              {listing.attributesSchema
                .filter((field) => listing.attributes[field.key] !== undefined)
                .map((field) => {
                  const raw = listing.attributes[field.key];
                  const option = field.options?.find((o) => o.value === raw);
                  return (
                    <View key={field.key} testID="spec-tile" style={{ minWidth: 104, padding: space.md, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, gap: 2 }}>
                      <AppText style={{ fontFamily: fonts.heading, fontSize: 17 }}>{option ? name({ nameAr: option.labelAr, nameEn: option.labelEn }) : `${raw}${field.unit ? ` ${field.unit}` : ''}`}</AppText>
                      <AppText variant="muted" style={{ fontSize: 12, lineHeight: 18 }}>{name({ nameAr: field.labelAr, nameEn: field.labelEn })}</AppText>
                    </View>
                  );
                })}
            </ScrollView>
          ) : null}

          <View>
            <AppText variant="title" style={{ fontSize: 18 }}>{t('listing.details')}</AppText>
            <Row label={t('listing.category')} value={name(listing.category)} />
            {listing.condition ? <Row label={t('listing.condition')} value={t(conditionKey(listing.condition))} /> : null}
            <Row label={t('listing.city')} value={listing.city} />
            {listing.isRealEstate ? null : <Row label={t('listing.quantity')} value={String(listing.quantity)} />}
            {listing.attributesSchema
              .filter((field) => listing.attributes[field.key] !== undefined)
              .map((field) => {
                const raw = listing.attributes[field.key];
                const option = field.options?.find((o) => o.value === raw);
                const value = option ? name({ nameAr: option.labelAr, nameEn: option.labelEn }) : `${raw}${field.unit ? ` ${field.unit}` : ''}`;
                return <Row key={field.key} label={name({ nameAr: field.labelAr, nameEn: field.labelEn })} value={value} />;
              })}
          </View>

          <View style={{ gap: space.xs }}>
            <AppText variant="title" style={{ fontSize: 18 }}>{t('listing.description')}</AppText>
            <AppText>{listing.description}</AppText>
          </View>
          {mine || status !== 'signedIn' ? null : <ReportButton targetType="listing" targetId={listing.id} label="report.listing" />}
        </View>
      </ScrollView>

      <View style={{ padding: space.lg, paddingBottom: Math.max(insets.bottom, space.lg), borderTopWidth: 1, borderTopColor: colors.border, gap: space.xs, width: '100%', maxWidth: 640, alignSelf: 'center' }}>
        {listing.isRealEstate ? (
          listing.contact && !mine ? (
            <>
              <AppText variant="muted" style={{ fontSize: 13, lineHeight: 20, textAlign: 'center' }}>{t('listing.contactOnly')}</AppText>
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                <View style={{ flex: 1 }}>
                  <Button testID="call" variant="ink" label={t('listing.call')} onPress={() => void Linking.openURL(`tel:${listing.contact!.phone}`)} />
                </View>
                <View style={{ flex: 1 }}>
                  <Pressable
                    testID="whatsapp"
                    accessibilityRole="link"
                    onPress={() => void Linking.openURL(`https://wa.me/${listing.contact!.phone.replace(/\D/g, '')}?text=${encodeURIComponent(t('listing.whatsappText', { title: listing.title }))}`)}
                    style={{ minHeight: 52, borderRadius: radius.button, backgroundColor: '#128C7E', alignItems: 'center', justifyContent: 'center' }}
                  >
                    <AppText style={{ fontFamily: fonts.button, fontSize: 16, color: colors.white }}>{t('listing.whatsapp')}</AppText>
                  </Pressable>
                </View>
              </View>
            </>
          ) : (
            <AppText variant="muted" style={{ textAlign: 'center' }}>{t('listing.ownListing')}</AppText>
          )
        ) : mine ? (
          <AppText variant="muted" style={{ textAlign: 'center' }}>{t('listing.ownListing')}</AppText>
        ) : listing.quantity < 1 ? (
          <Button testID="buy-now" label={t('listing.soldOut')} onPress={() => undefined} disabled />
        ) : (
          <>
            {cartError ? <Notice text={t(cartError)} /> : null}
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <View style={{ flex: 1 }}>
                <Button testID="add-to-cart" variant="outline" label={t(inCart ? 'listing.inCart' : 'listing.addToCart')} onPress={addToCart} disabled={inCart} />
              </View>
              <View style={{ flex: 1.4 }}>
                <Button testID="buy-now" label={`${t('listing.buyNow')} · ${price(listing.price)}`} onPress={buyNow} />
              </View>
            </View>
          </>
        )}
      </View>
    </Direction>
  );
}
