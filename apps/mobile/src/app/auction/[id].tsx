import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, Button, colors, Direction, Field, fonts, Icon, Notice, radius, space, touch, useAuth, useI18n } from '@be3li/mobile-kit';
import { ApiClientError, conditionKey, errorKey, marketKey, type AuctionDetail, type AuctionStatus, type MessageKey, type PaymentMethod } from '@be3li/shared';
import { AddressPicker } from '../../features/AddressPicker';
import { Countdown, useNow } from '../../features/Countdown';
import { Badge } from '../../features/ListingCard';
import { PayMethod } from '../../features/PayMethod';
import { usePlatform } from '../../features/platform';

const TINT = '#F3EEFF';
const STATUS: Record<AuctionStatus, MessageKey> = {
  scheduled: 'auction.scheduled',
  live: 'auction.live',
  awaiting_payment: 'auction.awaitingPayment',
  sold: 'auction.sold',
  unsold: 'auction.unsold',
  cancelled: 'auction.cancelled',
};

/** Purple action button; the auction's own colour, never used for anything else. */
function AuctionButton({ label, onPress, disabled, loading, testID }: { label: string; onPress(): void; disabled?: boolean; loading?: boolean; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled || !!loading, busy: !!loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={{ minHeight: 52, borderRadius: radius.button, backgroundColor: colors.auction, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.lg, opacity: disabled ? 0.5 : 1 }}
    >
      {loading ? <ActivityIndicator color={colors.white} /> : <Text style={{ fontFamily: fonts.button, fontSize: 16, color: colors.white }}>{label}</Text>}
    </Pressable>
  );
}

/** صفحة المزاد: العدّاد، أعلى مزايدة، المزايدة، الشراء الفوري، ودفع الفائز. */
export default function AuctionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, locale, rtl } = useI18n();
  const { api, status, user, refreshUser } = useAuth();
  const { price } = usePlatform();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const width = Math.min(windowWidth, 640);
  const now = useNow();

  const [detail, setDetail] = useState<AuctionDetail | null | undefined>(undefined);
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState<'bid' | 'buy' | 'checkout' | 'join' | null>(null);
  const [method, setMethod] = useState<PaymentMethod>('card');
  const [error, setError] = useState<MessageKey | null>(null);
  const [confirmBuy, setConfirmBuy] = useState(false);
  const [addressId, setAddressId] = useState<string | null>(null);
  const touched = useRef(false);

  const load = useCallback(async () => {
    try {
      setDetail(await api.auctions.get(id));
    } catch {
      setDetail((current) => current ?? null);
    }
  }, [api, id]);

  useEffect(() => {
    void load();
  }, [load, status]);

  // Live: the server pushes after every bid; the page then reloads its own view of it.
  useEffect(() => {
    let socket: WebSocket | null = null;
    let closed = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const connect = () => {
      socket = new WebSocket(api.auctions.socketUrl(id));
      socket.onmessage = () => void load();
      socket.onclose = () => {
        if (!closed) retry = setTimeout(connect, 3000);
      };
    };
    connect();
    // A quiet fallback in case the connection is blocked.
    const poll = setInterval(() => void load(), 20000);
    return () => {
      closed = true;
      clearTimeout(retry);
      clearInterval(poll);
      socket?.close();
    };
  }, [api, id, load]);

  const auction = detail?.auction;
  const endsAt = auction ? new Date(auction.endsAt).getTime() : 0;
  const startsAt = auction ? new Date(auction.startsAt).getTime() : 0;
  // The moment a clock runs out, ask the server what happened.
  const boundary = auction?.status === 'live' ? endsAt : auction?.status === 'scheduled' ? startsAt : 0;
  const passed = boundary > 0 && now >= boundary;
  useEffect(() => {
    if (!passed) return;
    const timer = setTimeout(() => void load(), 800);
    return () => clearTimeout(timer);
  }, [passed, load]);

  // The amount box follows the minimum until the bidder types their own.
  const minimum = detail?.nextMinimum;
  useEffect(() => {
    if (!minimum) return;
    setAmount((current) => (!touched.current || Number(current) < Number(minimum) ? String(Number(minimum)) : current));
  }, [minimum]);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/auctions'));
  const round = { width: touch.min, height: touch.min, borderRadius: touch.min / 2, backgroundColor: colors.white, alignItems: 'center' as const, justifyContent: 'center' as const };

  if (detail === undefined) {
    return (
      <Direction style={{ backgroundColor: colors.screen, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.auction} />
      </Direction>
    );
  }
  if (detail === null || !auction) {
    return (
      <Direction style={{ backgroundColor: colors.screen, paddingTop: insets.top + space.xl, padding: space.xl, gap: space.lg }}>
        <AppText variant="title" style={{ textAlign: 'center' }}>{t('listing.notFound')}</AppText>
        <Button variant="outline" label={t('nav.home')} onPress={() => router.replace('/')} />
      </Direction>
    );
  }

  const { listing, bids, mine } = detail;
  const own = user?.id === listing.seller.id;
  const live = auction.status === 'live' && now < endsAt;
  const iBid = bids.some((b) => b.mine);
  const increment = Number(auction.minIncrement);
  const quick = [0, 1, 2].map((steps) => Number((Number(detail.nextMinimum) + steps * increment).toFixed(3)));
  const buyNowOpen = live && auction.buyNowPrice !== null && (auction.currentBid === null || Number(auction.currentBid) < Number(auction.buyNowPrice));
  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-u-nu-latn' : 'en', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' });

  async function run(kind: 'bid' | 'buy' | 'checkout' | 'join', action: () => Promise<unknown>) {
    if (status !== 'signedIn') return router.push('/login');
    setBusy(kind);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');
      await load();
    } finally {
      setBusy(null);
    }
  }

  const join = () =>
    run('join', async () => {
      setDetail(await api.auctions.join(id, method));
      await refreshUser(); // the wallet balance may have changed
    });
  const placeBid = () =>
    run('bid', async () => {
      setDetail(await api.auctions.bid(id, amount));
      touched.current = false;
    });
  const buyNow = () =>
    run('buy', async () => {
      setDetail(await api.auctions.buyNow(id));
      setConfirmBuy(false);
    });
  const checkout = () =>
    run('checkout', async () => {
      if (!addressId) return;
      const order = await api.auctions.checkout(id, addressId);
      router.push(`/order/${order.id}`);
    });

  return (
    <Direction style={{ backgroundColor: colors.screen }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + space.xl, width: '100%', maxWidth: 640, alignSelf: 'center' }}>
        <View>
          <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false}>
            {listing.imageIds.map((imageId, index) => (
              <Image
                key={imageId}
                source={{ uri: api.mediaUrl(imageId) }}
                accessibilityLabel={t('listing.photoOf', { n: index + 1, total: listing.imageIds.length })}
                style={{ width, height: width * 0.8, backgroundColor: colors.bg }}
                resizeMode="cover"
              />
            ))}
          </ScrollView>
          <View style={{ position: 'absolute', top: insets.top + space.sm, start: space.md }}>
            <Pressable accessibilityRole="button" accessibilityLabel={t('admin.back')} onPress={back} style={round}>
              <View style={{ transform: [{ scaleX: rtl ? 1 : -1 }] }}>
                <Icon name="back" />
              </View>
            </Pressable>
          </View>
        </View>

        <View style={{ padding: space.lg, gap: space.lg }}>
          <View style={{ gap: space.sm }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, alignItems: 'center' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.auction, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 }}>
                <Icon name="auction" size={12} color={colors.white} />
                <Text style={{ fontFamily: fonts.button, fontSize: 12, color: colors.white }}>{t('auction.badge')}</Text>
              </View>
              <Badge label={t(marketKey(listing.market))} tone={listing.market} />
              {listing.condition ? <Badge label={t(conditionKey(listing.condition))} tone="muted" /> : null}
              <Badge label={t('listing.badgeDelivery')} tone="delivery" />
            </View>
            <AppText variant="title" accessibilityRole="header">{listing.title}</AppText>
          </View>

          {/* The heart of the page: price on one side, clock on the other. */}
          <View testID="auction-panel" style={{ backgroundColor: TINT, borderRadius: radius.card, padding: space.lg, gap: space.md }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
              <View style={{ flex: 1, gap: 2 }}>
                <AppText variant="muted" style={{ fontSize: 13 }}>{t(auction.currentBid ? 'auction.currentBid' : 'auction.startPrice')}</AppText>
                <Text testID="current-bid" style={{ fontFamily: fonts.heading, fontSize: 28, lineHeight: 40, color: colors.auction }}>
                  {price(auction.currentBid ?? auction.startPrice)}
                </Text>
                <AppText testID="bid-count" variant="muted" style={{ fontSize: 13 }}>
                  {auction.bidCount > 0 ? t('auction.bidCount', { count: auction.bidCount }) : t('auction.noBids')}
                </AppText>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 2 }}>
                {live || auction.status === 'scheduled' ? (
                  <>
                    <AppText variant="muted" style={{ fontSize: 13 }}>{t(live ? 'auction.endsIn' : 'auction.startsIn')}</AppText>
                    <Countdown testID="countdown" until={live ? auction.endsAt : auction.startsAt} style={{ fontSize: 20, lineHeight: 32, color: colors.ink }} />
                  </>
                ) : null}
                <View testID="auction-status" style={{ backgroundColor: live ? colors.auction : colors.ink, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 }}>
                  <Text style={{ fontFamily: fonts.button, fontSize: 12, color: colors.white }}>
                    {t(auction.status === 'live' && !live ? 'auction.ended' : STATUS[auction.status])}
                  </Text>
                </View>
              </View>
            </View>

            {live && mine.highest ? <Notice tone="success" text={t('auction.youLead')} /> : null}
            {live && iBid && !mine.highest ? <Notice text={t('auction.outbid')} /> : null}
          </View>

          {/* The winner's turn to pay. */}
          {mine.offered && mine.offerExpiresAt ? (
            <View testID="won" style={{ borderWidth: 1.5, borderColor: colors.auction, borderRadius: radius.card, padding: space.lg, gap: space.md }}>
              <AppText style={{ fontFamily: fonts.heading, fontSize: 18 }}>{t('auction.wonTitle')}</AppText>
              <AppText>{t('auction.wonBody', { amount: price(mine.offeredAmount ?? '0') })}</AppText>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <AppText variant="muted">{t('auction.payWithin')}</AppText>
                <Countdown testID="pay-countdown" until={mine.offerExpiresAt} style={{ fontSize: 20, color: colors.danger }} />
              </View>
              {mine.orderId ? (
                <AuctionButton testID="open-order" label={t('auction.openOrder')} onPress={() => router.push(`/order/${mine.orderId}`)} />
              ) : (
                <>
                  <AddressPicker value={addressId} onChange={setAddressId} />
                  <AuctionButton testID="auction-checkout" label={t('auction.continueToPay')} onPress={checkout} disabled={!addressId} loading={busy === 'checkout'} />
                </>
              )}
            </View>
          ) : null}

          {/* Bidding. */}
          {live && own ? <Notice tone="info" text={t('auction.ownAuction')} /> : null}
          {live && !own ? (
            <View style={{ gap: space.md }}>
              {status === 'signedIn' && !mine.entered ? (
                <View testID="entry" style={{ borderWidth: 1.5, borderColor: colors.auction, borderRadius: radius.card, padding: space.lg, gap: space.md }}>
                  <AppText style={{ fontFamily: fonts.heading, fontSize: 17 }}>{t('auction.entryTitle', { amount: price(detail.entryFee) })}</AppText>
                  <AppText variant="muted" style={{ fontSize: 14, lineHeight: 22 }}>{t('auction.entryBody', { percent: detail.entryPercent })}</AppText>
                  <PayMethod value={method} onChange={setMethod} amount={detail.entryFee} />
                  {error ? <Notice text={t(error)} /> : null}
                  <AuctionButton testID="enter-auction" label={t('auction.enter', { amount: price(detail.entryFee) })} onPress={join} loading={busy === 'join'} />
                </View>
              ) : status === 'signedIn' ? (
                <>
                  <AppText testID="entered" variant="muted" style={{ fontSize: 13 }}>✓ {t('auction.entered')}</AppText>
                  <View style={{ flexDirection: 'row', gap: space.sm }}>
                    {quick.map((value) => {
                      const chosen = Number(amount) === value;
                      return (
                        <Pressable
                          key={value}
                          testID="quick-bid"
                          accessibilityRole="button"
                          accessibilityState={{ selected: chosen }}
                          onPress={() => {
                            touched.current = true;
                            setAmount(String(value));
                          }}
                          style={{ flex: 1, minHeight: touch.min, borderRadius: radius.button, borderWidth: 1.5, borderColor: chosen ? colors.auction : colors.border, backgroundColor: chosen ? TINT : colors.surface, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}
                        >
                          <Text numberOfLines={1} style={{ fontFamily: fonts.button, fontSize: 14, color: chosen ? colors.auction : colors.ink }}>{price(value)}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <Field
                    testID="bid-amount"
                    label={t('auction.yourBid')}
                    hint={t('auction.nextMinimum', { amount: price(detail.nextMinimum) })}
                    value={amount}
                    onChangeText={(v) => {
                      touched.current = true;
                      setAmount(v.replace(/[^0-9.]/g, ''));
                    }}
                    keyboardType="decimal-pad"
                    ltr
                  />
                  {error ? <Notice text={t(error)} /> : null}
                  <AuctionButton testID="place-bid" label={`${t('auction.placeBid')} · ${price(amount || '0')}`} onPress={placeBid} disabled={!(Number(amount) >= Number(detail.nextMinimum))} loading={busy === 'bid'} />
                </>
              ) : (
                <AuctionButton testID="login-to-bid" label={t('auction.loginToBid')} onPress={() => router.push('/login')} />
              )}
              {buyNowOpen && (mine.entered || status !== 'signedIn') ? (
                confirmBuy ? (
                  <View style={{ flexDirection: 'row', gap: space.sm }}>
                    <View style={{ flex: 1 }}>
                      <Button testID="buy-now-confirm" variant="ink" label={t('auction.buyNowConfirm')} onPress={buyNow} loading={busy === 'buy'} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Button variant="outline" label={t('admin.cancel')} onPress={() => setConfirmBuy(false)} />
                    </View>
                  </View>
                ) : (
                  <Button
                    testID="buy-now"
                    variant="outline"
                    label={t('auction.buyNow', { amount: price(auction.buyNowPrice ?? '0') })}
                    onPress={() => (status === 'signedIn' ? setConfirmBuy(true) : router.push('/login'))}
                  />
                )
              ) : null}
              <AppText variant="muted" style={{ fontSize: 13, lineHeight: 20 }}>
                {t('auction.depositNote')} {t('auction.extendNote')}
              </AppText>
            </View>
          ) : null}
          {!live && error ? <Notice text={t(error)} /> : null}

          <View style={{ gap: space.sm }}>
            <AppText variant="label" style={{ fontSize: 15 }}>{t('auction.history')}</AppText>
            {bids.length === 0 ? (
              <AppText variant="muted">{t('auction.noBids')}</AppText>
            ) : (
              bids.map((b, index) => (
                <View key={`${b.createdAt}-${b.amount}`} testID="bid-row" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexShrink: 1 }}>
                    <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: index === 0 ? colors.auction : TINT, alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={{ fontFamily: fonts.button, fontSize: 13, color: index === 0 ? colors.white : colors.auction }}>{b.bidder.charAt(0)}</Text>
                    </View>
                    <View>
                      <AppText variant="label">{b.mine ? t('auction.you') : b.bidder}</AppText>
                      <AppText variant="muted" style={{ fontSize: 12, lineHeight: 18 }}>{date.format(new Date(b.createdAt))}</AppText>
                    </View>
                  </View>
                  <Text style={{ fontFamily: fonts.heading, fontSize: 15, color: index === 0 ? colors.auction : colors.ink }}>{price(b.amount)}</Text>
                </View>
              ))
            )}
          </View>

          <View style={{ gap: space.sm }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <AppText variant="muted">{t('auction.startPrice')}</AppText>
              <AppText variant="label">{price(auction.startPrice)}</AppText>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <AppText variant="muted">{t('auction.minIncrement')}</AppText>
              <AppText variant="label">{price(auction.minIncrement)}</AppText>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <AppText variant="muted">{t('auction.buyerFee')}</AppText>
              <AppText testID="buyer-fee" variant="label">{price(detail.buyerFee)}</AppText>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <AppText variant="muted">{t('listing.seller')}</AppText>
              <AppText variant="label">{listing.seller.businessName}</AppText>
            </View>
          </View>
          <AppText>{listing.description}</AppText>
        </View>
      </ScrollView>
    </Direction>
  );
}
