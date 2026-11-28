import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, PanResponder, Pressable, Text, TextInput, View } from 'react-native';
import { AppText, Button, colors, Field, fonts, Icon, radius, space, touch, useAuth, useI18n } from '@be3li/mobile-kit';
import { conditionKey, ITEM_CONDITIONS, type ItemCondition, type ListingCard as Card, type ListingSort, type MessageKey } from '@be3li/shared';
import { Be3liLogo } from '@be3li/ui/native';
import { Banners } from '../../features/Banners';
import { Chips } from '../../features/Chips';
import { ListingCard } from '../../features/ListingCard';
import { usePlatform } from '../../features/platform';

type Tab = 'new' | 'used' | 'auction';
const TABS: { id: Tab; label: MessageKey }[] = [
  { id: 'new', label: 'market.new' },
  { id: 'used', label: 'market.used' },
  { id: 'auction', label: 'market.auction' },
];

interface Filters {
  priceMin: string;
  priceMax: string;
  city: string;
  condition: ItemCondition | null;
  sort: ListingSort;
}
const NO_FILTERS: Filters = { priceMin: '', priceMax: '', city: '', condition: null, sort: 'newest' };

export default function Home() {
  const { t, locale, rtl, textAlign } = useI18n();
  const { api, status } = useAuth();
  const { categories, cartCount } = usePlatform();
  const router = useRouter();

  const [tab, setTab] = useState<Tab>('new');
  const [category, setCategory] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [draft, setDraft] = useState<Filters>(NO_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [items, setItems] = useState<Card[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [approximate, setApproximate] = useState(false);
  const [unread, setUnread] = useState(0);
  const request = useRef(0);

  // Search as the user types, after a short pause.
  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), 350);
    return () => clearTimeout(timer);
  }, [text]);

  const load = useCallback(
    async (nextPage: number) => {
      const id = ++request.current;
      setLoading(true);
      try {
        if (tab === 'auction') {
          // Auctions come whole, ending soonest first.
          const auctions = await api.auctions.list(q || undefined);
          if (id !== request.current) return;
          setApproximate(false);
          setItems(auctions);
          setTotal(auctions.length);
          setPage(1);
          return;
        }
        const result = await api.listings.search({
          // A search looks in every section at once: new, used and auctions.
          market: q ? undefined : tab,
          categoryId: category ?? undefined,
          q: q || undefined,
          priceMin: filters.priceMin ? Number(filters.priceMin) : undefined,
          priceMax: filters.priceMax ? Number(filters.priceMax) : undefined,
          city: filters.city || undefined,
          // Condition only means something in the used market.
          condition: tab === 'used' && !q ? (filters.condition ?? undefined) : undefined,
          sort: filters.sort,
          page: nextPage,
        });
        if (id !== request.current) return; // a newer search already replaced this one
        setApproximate(!!result.approximate);
        setItems((current) => (nextPage === 1 ? result.items : [...current, ...result.items]));
        setTotal(result.total);
        setPage(nextPage);
      } catch {
        if (id === request.current && nextPage === 1) setItems([]);
      } finally {
        if (id === request.current) setLoading(false);
      }
    },
    [api, tab, category, q, filters],
  );

  useEffect(() => {
    void load(1);
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      if (status === 'signedIn') void api.notifications.list().then((n) => setUnread(n.unread)).catch(() => undefined);
    }, [api, status]),
  );

  // Swipe sideways to move between جديد · مستعمل · مزاد.
  const swipe = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 24 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
        onPanResponderRelease: (_e, g) => {
          if (Math.abs(g.dx) < 60) return;
          // The tabs follow the reading direction, so the swipe does too.
          const forward = rtl ? g.dx > 0 : g.dx < 0;
          setTab((current) => {
            const index = TABS.findIndex((x) => x.id === current) + (forward ? 1 : -1);
            return TABS[Math.max(0, Math.min(TABS.length - 1, index))].id;
          });
        },
      }),
    [rtl],
  );

  const chips = [{ value: null as string | null, label: t('common.all') }].concat(
    categories.map((c) => ({ value: c.id, label: locale === 'ar' ? c.nameAr : c.nameEn })),
  );
  const activeFilters = [filters.priceMin, filters.priceMax, filters.city, tab === 'used' ? filters.condition : null].filter(Boolean).length + (filters.sort === 'cheapest' ? 1 : 0);

  const header = (
    <View style={{ gap: space.md, paddingBottom: space.md }}>
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.lg, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Be3liLogo size={30} fontFamily={fonts.heading} />
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          {[
            { id: 'cart', icon: 'cart' as const, label: t('cart.title'), href: '/cart' as const, count: cartCount, badge: 'cart-badge' },
            { id: 'bell', icon: 'bell' as const, label: t('notif.title'), href: '/notifications' as const, count: unread, badge: 'unread-badge' },
          ].map((button) => (
            <Pressable
              key={button.id}
              testID={button.id}
              accessibilityRole="button"
              accessibilityLabel={button.label}
              onPress={() => router.push(button.href)}
              style={{ width: touch.min, height: touch.min, borderRadius: radius.button, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}
            >
              <Icon name={button.icon} size={22} />
              {button.count > 0 ? (
                <View testID={button.badge} style={{ position: 'absolute', top: -4, end: -4, minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ fontFamily: fonts.heading, fontSize: 11, color: colors.ink }}>{button.count}</Text>
                </View>
              ) : null}
            </Pressable>
          ))}
        </View>
      </View>

      <View style={{ paddingHorizontal: space.lg, flexDirection: 'row', gap: space.sm }}>
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 48, paddingHorizontal: space.lg, borderRadius: radius.button, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border }}>
          <Icon name="search" size={20} color={colors.muted} />
          <TextInput
            testID="search"
            accessibilityLabel={t('common.search')}
            placeholder={t('home.searchPlaceholder')}
            placeholderTextColor={colors.mutedSoft}
            value={text}
            onChangeText={setText}
            returnKeyType="search"
            style={{ flex: 1, minHeight: 48, fontFamily: fonts.text, fontSize: 16, color: colors.ink, textAlign }}
          />
        </View>
        <Pressable
          testID="open-filters"
          accessibilityRole="button"
          accessibilityLabel={t('filter.title')}
          onPress={() => {
            setDraft(filters);
            setFiltersOpen((open) => !open);
          }}
          style={{ width: 48, height: 48, borderRadius: radius.button, backgroundColor: activeFilters ? colors.ink : colors.white, borderWidth: 1, borderColor: activeFilters ? colors.ink : colors.border, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="sliders" size={22} color={activeFilters ? colors.white : colors.ink} />
        </Pressable>
      </View>

      {/* الفلتر العلوي: ثلاث كلمات بدون صناديق، والمختار أكبر وتحته خط برتقالي. */}
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', justifyContent: 'center', gap: space.xl }}>
        {TABS.map((item) => {
          const active = item.id === tab;
          return (
            <Pressable
              key={item.id}
              testID={`market-${item.id}`}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => setTab(item.id)}
              style={{ minHeight: touch.min, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xs }}
            >
              <Text style={{ fontFamily: active ? fonts.heading : fonts.text, fontSize: active ? 17 : 16, color: active ? colors.ink : colors.mutedSoft }}>
                {t(item.label)}
              </Text>
              <View style={{ width: 26, height: 3, borderRadius: 2, marginTop: 3, backgroundColor: active ? colors.brand : 'transparent' }} />
            </Pressable>
          );
        })}
      </View>

      {filtersOpen ? (
        <View testID="filters" style={{ marginHorizontal: space.lg, padding: space.lg, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, gap: space.md }}>
          <View style={{ flexDirection: 'row', gap: space.md }}>
            <View style={{ flex: 1 }}>
              <Field testID="price-min" label={t('filter.priceMin')} value={draft.priceMin} onChangeText={(v) => setDraft({ ...draft, priceMin: v.replace(/[^0-9.]/g, '') })} keyboardType="decimal-pad" ltr />
            </View>
            <View style={{ flex: 1 }}>
              <Field testID="price-max" label={t('filter.priceMax')} value={draft.priceMax} onChangeText={(v) => setDraft({ ...draft, priceMax: v.replace(/[^0-9.]/g, '') })} keyboardType="decimal-pad" ltr />
            </View>
          </View>
          <Field testID="filter-city" label={t('filter.city')} value={draft.city} onChangeText={(v) => setDraft({ ...draft, city: v })} />
          {tab === 'used' ? (
            <View style={{ gap: space.sm }}>
              <AppText variant="label">{t('filter.condition')}</AppText>
              <Chips
                wrap
                testID="filter-condition"
                value={draft.condition}
                onChange={(condition) => setDraft({ ...draft, condition })}
                options={[{ value: null as ItemCondition | null, label: t('filter.any') }].concat(ITEM_CONDITIONS.map((c) => ({ value: c, label: t(conditionKey(c)) })))}
              />
            </View>
          ) : null}
          <View style={{ gap: space.sm }}>
            <AppText variant="label">{t('filter.sort')}</AppText>
            <Chips
              wrap
              testID="filter-sort"
              value={draft.sort}
              onChange={(sort) => setDraft({ ...draft, sort })}
              options={[{ value: 'newest' as ListingSort, label: t('filter.newest') }, { value: 'cheapest' as ListingSort, label: t('filter.cheapest') }]}
            />
          </View>
          <Button
            testID="apply-filters"
            variant="ink"
            label={t('filter.apply')}
            onPress={() => {
              setFilters(draft);
              setFiltersOpen(false);
            }}
          />
          <Button
            variant="text"
            label={t('filter.clear')}
            onPress={() => {
              setFilters(NO_FILTERS);
              setDraft(NO_FILTERS);
              setFiltersOpen(false);
            }}
          />
        </View>
      ) : null}

      <Chips testID="category-chip" options={chips} value={category} onChange={setCategory} />

      {/* The admin team's ad for this place: the auctions, the chosen category, or the market. */}
      <Banners placement={tab === 'auction' ? 'auctions' : 'home'} categoryId={tab === 'auction' ? null : category} />

      {!loading && (tab !== 'auction' || q) ? (
        <View style={{ paddingHorizontal: space.lg, gap: 2 }}>
          <AppText testID="result-count" variant="muted" style={{ fontSize: 13 }}>
            {t('home.results', { count: total })}
            {q && tab !== 'auction' ? ` · ${t('search.allSections')}` : ''}
          </AppText>
          {approximate ? <AppText testID="search-approximate" style={{ fontSize: 13, color: colors.brandText }}>{t('search.approximate', { q })}</AppText> : null}
        </View>
      ) : null}
    </View>
  );

  const empty =
    loading ? (
      <ActivityIndicator color={colors.brand} style={{ padding: space.xxl }} />
    ) : tab === 'auction' ? (
      <View testID="empty" style={{ alignItems: 'center', padding: space.xxl, gap: space.sm }}>
        <Icon name="auction" size={36} color={colors.auction} />
        <AppText variant="muted" style={{ textAlign: 'center' }}>{t('auction.empty')}</AppText>
      </View>
    ) : (
      <View testID="empty" style={{ alignItems: 'center', padding: space.xxl, gap: space.xs }}>
        <AppText variant="title" style={{ textAlign: 'center', fontSize: 17 }}>{t('home.empty')}</AppText>
        <AppText variant="muted" style={{ textAlign: 'center' }}>{t('home.emptyHint')}</AppText>
      </View>
    );

  return (
    <View style={{ flex: 1 }} {...swipe.panHandlers}>
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        numColumns={2}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        columnWrapperStyle={{ gap: space.md, paddingHorizontal: space.lg }}
        contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item, index }) => (
          <>
            <ListingCard listing={item} />
            {/* Keeps a lone last card at half width. */}
            {index === items.length - 1 && items.length % 2 === 1 ? <View style={{ flex: 1 }} /> : null}
          </>
        )}
        ListFooterComponent={
          tab !== 'auction' && items.length < total ? (
            <View style={{ paddingHorizontal: space.lg }}>
              <Button testID="load-more" variant="outline" label={t('home.loadMore')} onPress={() => load(page + 1)} loading={loading} />
            </View>
          ) : undefined
        }
      />
    </View>
  );
}
