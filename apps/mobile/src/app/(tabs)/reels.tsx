import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Platform, Pressable, Share, Text, TextInput, View, type LayoutChangeEvent } from 'react-native';
import { AppText, colors, fonts, Icon, radius, space, touch, useAuth, useI18n, type IconName } from '@be3li/mobile-kit';
import type { Market, MessageKey, ReelItem } from '@be3li/shared';
import { usePlatform } from '../../features/platform';
import { ReelBackdrop, ReelVideo } from '../../features/ReelVideo';

type Tab = Market | 'auction';
const TABS: { id: Tab; label: MessageKey }[] = [
  { id: 'new', label: 'market.new' },
  { id: 'used', label: 'market.used' },
  { id: 'auction', label: 'market.auction' },
];
const DARK = '#0B0F19';
const shadow = { textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } };

function Action({ icon, label, onPress, active = false, testID }: { icon: IconName; label: string; onPress(): void; active?: boolean; testID?: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: active }} onPress={onPress} hitSlop={6} style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: 'rgba(255,255,255,0.28)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.35)', alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} size={22} color={active ? colors.brand : colors.white} fill={active ? colors.brand : 'none'} />
    </Pressable>
  );
}

/** ريلز البائعين: فيديو بكامل الشاشة، سحب لفوق/تحت، وشراء من نفس الشاشة. */
export default function Reels() {
  const { t, rtl } = useI18n();
  const { api, status } = useAuth();
  const { price, isFavorite, toggleFavorite, setCheckoutItems } = usePlatform();
  const router = useRouter();

  const [tab, setTab] = useState<Tab>('new');
  const [reels, setReels] = useState<ReelItem[] | null>(null);
  const [height, setHeight] = useState(0);
  const [index, setIndex] = useState(0);
  // Videos start silent; the first touch turns the sound on for the whole feed.
  const [muted, setMuted] = useState(true);
  const [focused, setFocused] = useState(true);
  const [shared, setShared] = useState(false);
  const [progress, setProgress] = useState(0);
  const [searching, setSearching] = useState(false);
  const [text, setText] = useState('');
  const [q, setQ] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), 400);
    return () => clearTimeout(timer);
  }, [text]);

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false); // leaving the tab pauses playback
    }, []),
  );

  useEffect(() => {
    if (tab === 'auction') return setReels([]);
    let cancelled = false;
    setReels(null);
    setIndex(0);
    void api.listings
      .reels({ market: tab, q: q || undefined })
      .then((r) => !cancelled && setReels(r.items))
      .catch(() => !cancelled && setReels([]));
    return () => {
      cancelled = true;
    };
  }, [api, tab, q]);

  const onViewable = useRef(({ viewableItems }: { viewableItems: { index?: number | null }[] }) => {
    const first = viewableItems[0];
    if (first?.index != null) {
      setIndex(first.index);
      setProgress(0);
    }
  }).current;

  async function share(reel: ReelItem) {
    const message = t('reels.shareText', { title: reel.title });
    try {
      if (Platform.OS === 'web') {
        await globalThis.navigator?.clipboard?.writeText(message);
        setShared(true);
        setTimeout(() => setShared(false), 2000);
      } else {
        await Share.share({ message });
      }
    } catch {
      // Sharing was dismissed.
    }
  }

  async function message(reel: ReelItem) {
    if (status !== 'signedIn') return router.push('/login');
    try {
      router.push(`/chat/${(await api.chats.start(reel.id)).id}`);
    } catch {
      // Own listing, or it just left the market: nothing to open.
    }
  }

  function buy(reel: ReelItem) {
    if (status !== 'signedIn') return router.push('/login');
    setCheckoutItems([{ listingId: reel.id, quantity: 1 }]);
    router.push('/checkout');
  }

  const header = (
    <View style={{ position: 'absolute', top: space.md, start: 0, end: 0, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: space.xl, zIndex: 2 }}>
      {TABS.map((item) => {
        const active = item.id === tab;
        return (
          <Pressable key={item.id} testID={`reels-${item.id}`} accessibilityRole="tab" accessibilityState={{ selected: active }} onPress={() => setTab(item.id)} style={{ minHeight: touch.min, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={[{ fontFamily: active ? fonts.heading : fonts.text, fontSize: active ? 17 : 16, color: colors.white, opacity: active ? 1 : 0.7 }, shadow]}>{t(item.label)}</Text>
            <View style={{ width: 26, height: 3, borderRadius: 2, marginTop: 3, backgroundColor: active ? colors.white : 'transparent' }} />
          </Pressable>
        );
      })}
      <Pressable testID="reels-search-toggle" accessibilityRole="button" accessibilityLabel={t('common.search')} accessibilityState={{ expanded: searching }} onPress={() => { if (searching) setText(''); setSearching(!searching); }} style={{ position: 'absolute', end: space.md, width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={searching ? 'close' : 'search'} color={colors.white} />
      </Pressable>
      {searching ? (
        <View style={{ position: 'absolute', top: touch.min + 6, start: space.lg, end: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 46, paddingHorizontal: space.lg, borderRadius: radius.pill, backgroundColor: colors.white }}>
          <Icon name="search" size={18} color={colors.muted} />
          <TextInput testID="reels-search" autoFocus accessibilityLabel={t('common.search')} placeholder={t('search.reels')} placeholderTextColor={colors.mutedSoft} value={text} onChangeText={setText} returnKeyType="search" style={{ flex: 1, minHeight: 46, fontFamily: fonts.text, fontSize: 15, color: colors.ink, textAlign: rtl ? 'right' : 'left' }} />
        </View>
      ) : null}
    </View>
  );

  const onLayout = (e: LayoutChangeEvent) => setHeight(e.nativeEvent.layout.height);

  return (
    <View style={{ flex: 1, backgroundColor: DARK }} onLayout={onLayout}>
      {header}
      {reels === null || height === 0 ? (
        <ActivityIndicator color={colors.brand} style={{ flex: 1 }} />
      ) : reels.length === 0 ? (
        <View testID="reels-empty" style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, gap: space.sm }}>
          <Icon name="reels" size={40} color={colors.white} />
          <AppText variant="title" style={{ color: colors.white, textAlign: 'center' }}>{t(tab === 'auction' ? 'home.auctionsSoon' : 'reels.empty')}</AppText>
          {tab === 'auction' ? null : <AppText style={{ color: '#D1D5DB', textAlign: 'center' }}>{t('reels.emptyHint')}</AppText>}
        </View>
      ) : (
        <FlatList
          data={reels}
          keyExtractor={(item) => item.id}
          pagingEnabled
          snapToInterval={height}
          decelerationRate="fast"
          showsVerticalScrollIndicator={false}
          onViewableItemsChanged={onViewable}
          viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
          getItemLayout={(_data, i) => ({ length: height, offset: height * i, index: i })}
          windowSize={3}
          renderItem={({ item, index: i }) => {
            const active = i === index;
            // The current reel plays; the next one is mounted so it loads ahead; the rest show their cover.
            const mounted = active || i === index + 1;
            const cover = item.coverImageId ? api.mediaUrl(item.coverImageId) : undefined;
            const liked = isFavorite(item.id);
            return (
              <View testID="reel" style={{ height, backgroundColor: '#000' }}>
                {mounted && item.videoId ? (
                  <ReelVideo uri={api.mediaUrl(item.videoId)} coverUri={cover} active={active && focused} muted={muted} onProgress={setProgress} fit="contain" />
                ) : cover ? (
                  <>
                    <ReelBackdrop uri={cover} />
                    <Image source={{ uri: cover }} style={{ width: '100%', height: '100%' }} resizeMode="contain" />
                  </>
                ) : null}

                {/* Touching the video turns the sound on or off. */}
                <Pressable testID="reel-sound" accessibilityRole="button" accessibilityLabel={t('reels.tapForSound')} onPress={() => setMuted((m) => !m)} style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0 }} />
                {muted && active ? (
                  <View pointerEvents="none" style={{ position: 'absolute', top: 124, alignSelf: 'center', backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 4 }}>
                    <Text style={{ fontFamily: fonts.button, fontSize: 12, color: colors.white }}>{t('reels.tapForSound')}</Text>
                  </View>
                ) : null}

                {/* Who is selling, at the top. */}
                <Pressable accessibilityRole="link" onPress={() => router.push(`/listing/${item.id}`)} style={{ position: 'absolute', top: 64, start: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                  <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.brand, borderWidth: 2, borderColor: colors.white, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ fontFamily: fonts.heading, fontSize: 18, color: colors.ink }}>{item.seller.businessName.trim().charAt(0)}</Text>
                  </View>
                  <View>
                    <Text style={[{ fontFamily: fonts.button, fontSize: 15, color: colors.white }, shadow]}>{item.seller.businessName}</Text>
                    {item.seller.verified ? <Text style={[{ fontFamily: fonts.text, fontSize: 12, color: colors.white, opacity: 0.85 }, shadow]}>{`✓ ${t('listing.verified')}`}</Text> : null}
                  </View>
                </Pressable>

                <View pointerEvents="box-none" style={{ position: 'absolute', bottom: 0, start: 0, end: 0, padding: space.lg, paddingTop: space.xl, gap: space.md, backgroundColor: 'rgba(11,15,25,0.38)' }}>
                  <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.md }}>
                    {/* Headline and a line of description, large over the video. */}
                    <Pressable accessibilityRole="link" onPress={() => router.push(`/listing/${item.id}`)} style={{ flex: 1, gap: space.xs }}>
                      <Text testID="reel-title" numberOfLines={2} style={[{ fontFamily: fonts.heading, fontSize: 26, lineHeight: 38, color: colors.white, textAlign: 'auto' }, shadow]}>{item.title}</Text>
                      <Text numberOfLines={2} style={[{ fontFamily: fonts.text, fontSize: 14, lineHeight: 22, color: colors.white, opacity: 0.92, textAlign: 'auto' }, shadow]}>{item.description}</Text>
                    </Pressable>
                    <View style={{ gap: space.sm }}>
                      <Action testID="reel-chat" icon="chat" label={t('chat.withSeller')} onPress={() => void message(item)} />
                      <Action testID="reel-share" icon="share" label={t('reels.share')} onPress={() => share(item)} />
                      <Action testID="reel-like" icon="heart" label={t('reels.like')} active={liked} onPress={() => (status === 'signedIn' ? void toggleFavorite(item.id) : router.push('/login'))} />
                    </View>
                  </View>

                  {/* How far the video is. */}
                  <View pointerEvents="none" style={{ height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.3)', direction: 'ltr' }}>
                    <View testID="reel-progress" style={{ width: `${Math.round((active ? progress : 0) * 100)}%`, height: 3, borderRadius: 2, backgroundColor: colors.white }} />
                  </View>

                  {/* The product, its price, and one button to buy it. */}
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                    {cover ? <Image source={{ uri: cover }} style={{ width: 46, height: 46, borderRadius: 23, borderWidth: 2, borderColor: colors.white, backgroundColor: colors.bg }} /> : null}
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={1} style={[{ fontFamily: fonts.button, fontSize: 14, color: colors.white, textAlign: 'auto' }, shadow]}>{item.title}</Text>
                      {item.deliveryEnabled ? <Text style={[{ fontFamily: fonts.text, fontSize: 12, color: colors.white, opacity: 0.85, textAlign: 'auto' }, shadow]}>{t('listing.badgeDelivery')}</Text> : null}
                    </View>
                    <Text style={[{ fontFamily: fonts.heading, fontSize: 19, color: colors.white }, shadow]}>{price(item.price)}</Text>
                    <Pressable testID="reel-buy" accessibilityRole="button" accessibilityLabel={`${t('listing.buyNow')} ${price(item.price)}`} onPress={() => buy(item)} style={{ minHeight: 48, paddingHorizontal: space.xl, borderRadius: radius.pill, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={{ fontFamily: fonts.button, fontSize: 16, color: colors.ink }}>{t('listing.buyNow')}</Text>
                    </Pressable>
                  </View>
                </View>
              </View>
            );
          }}
        />
      )}
      {shared ? (
        <View pointerEvents="none" style={{ position: 'absolute', bottom: 260, alignSelf: 'center', backgroundColor: colors.white, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 6 }}>
          <Text style={{ fontFamily: fonts.button, fontSize: 13, color: colors.ink }}>{t('reels.shared')}</Text>
        </View>
      ) : null}
    </View>
  );
}
