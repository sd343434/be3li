import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useAuth, useI18n } from '@be3li/mobile-kit';
import { formatPrice, GOVERNORATES, type CategoryNode, type OrderItemInput, type Region } from '@be3li/shared';

interface PlatformValue {
  categories: CategoryNode[];
  /** The regions of the country the platform works in. */
  regions: Region[];
  /** Formats a price with the platform currency (plain number until one is set). */
  price(value: string | number): string;
  isFavorite(listingId: string): boolean;
  toggleFavorite(listingId: string): Promise<void>;
  /** Bumped when favorites change, so lists can refresh. */
  favoritesVersion: number;
  depositPercent: number;
  sameDayExtraFee: number;
  /** False when the admin team switched same-day delivery off. */
  sameDayEnabled: boolean;
  /** Card payments are off until a gateway is connected; then everything is paid from the wallet. */
  cardEnabled: boolean;
  /** Where to send a CliQ transfer to top up the wallet. */
  cliqAlias: string;
  cliqName: string;
  /** Label for a delivery fee: with the distance when it is priced by distance. */
  deliveryLabel(km: number | null): string;
  /** Number of lines in the cart, for the badge. */
  cartCount: number;
  refreshCart(): Promise<void>;
  /** What the checkout screen is about to order. */
  checkoutItems: OrderItemInput[];
  setCheckoutItems(items: OrderItemInput[]): void;
}

const PlatformContext = createContext<PlatformValue | null>(null);

/** Things every screen shares: categories, currency and the user's favorites. */
export function PlatformProvider({ children }: { children: ReactNode }) {
  const { api, status } = useAuth();
  const { locale, t } = useI18n();
  const [categories, setCategories] = useState<CategoryNode[]>([]);
  const [currency, setCurrency] = useState<string | null>(null);
  const [regions, setRegions] = useState<Region[]>(() => GOVERNORATES.map((g) => ({ ...g })));
  const [depositPercent, setDepositPercent] = useState(10);
  const [feeMode, setFeeMode] = useState<'distance' | 'fixed'>('distance');
  const [sameDayExtraFee, setSameDayExtraFee] = useState(0);
  const [sameDayEnabled, setSameDayEnabled] = useState(false);
  const [pay, setPay] = useState({ cardEnabled: false, cliqAlias: '', cliqName: '' });
  const [cartCount, setCartCount] = useState(0);
  const [checkoutItems, setCheckoutItems] = useState<OrderItemInput[]>([]);
  const [favorites, setFavorites] = useState<Set<string>>(new Set());
  const [favoritesVersion, setVersion] = useState(0);

  useEffect(() => {
    void api.categories().then(setCategories).catch(() => undefined);
    void api
      .settings()
      .then((s) => {
        setCurrency(s.currency);
        if (s.regions?.length) setRegions(s.regions);
        setDepositPercent(s.depositPercent);
        setFeeMode(s.deliveryFeeMode);
        setSameDayExtraFee(s.sameDayExtraFee);
        setSameDayEnabled(s.sameDayEnabled);
        setPay({ cardEnabled: s.cardPaymentsEnabled, cliqAlias: s.cliqAlias, cliqName: s.cliqName });
      })
      .catch(() => undefined);
  }, [api]);

  const refreshCart = useCallback(async () => {
    try {
      setCartCount((await api.cart.list()).length);
    } catch {
      // Keep the last known count.
    }
  }, [api]);

  useEffect(() => {
    if (status !== 'signedIn') {
      setFavorites(new Set());
      setCartCount(0);
      return;
    }
    void api.favorites.ids().then((ids) => setFavorites(new Set(ids))).catch(() => undefined);
    void refreshCart();
  }, [api, status, refreshCart]);

  const toggleFavorite = useCallback(
    async (listingId: string) => {
      const wasFavorite = favorites.has(listingId);
      const apply = (on: boolean) =>
        setFavorites((current) => {
          const next = new Set(current);
          if (on) next.add(listingId);
          else next.delete(listingId);
          return next;
        });
      // Show the change at once; undo it if the server refuses.
      apply(!wasFavorite);
      try {
        await (wasFavorite ? api.favorites.remove(listingId) : api.favorites.add(listingId));
        setVersion((v) => v + 1);
      } catch {
        apply(wasFavorite);
      }
    },
    [api, favorites],
  );

  const value = useMemo<PlatformValue>(
    () => ({
      categories,
      regions,
      price: (v) => formatPrice(v, currency, locale),
      isFavorite: (id) => favorites.has(id),
      toggleFavorite,
      favoritesVersion,
      depositPercent,
      sameDayExtraFee,
      sameDayEnabled,
      ...pay,
      deliveryLabel: (km) => (feeMode === 'fixed' || km === null ? t('checkout.deliveryFeeFixed') : t('checkout.deliveryFee', { km })),
      cartCount,
      refreshCart,
      checkoutItems,
      setCheckoutItems,
    }),
    [categories, regions, currency, locale, favorites, toggleFavorite, favoritesVersion, depositPercent, sameDayExtraFee, sameDayEnabled, pay, feeMode, t, cartCount, refreshCart, checkoutItems],
  );
  return <PlatformContext.Provider value={value}>{children}</PlatformContext.Provider>;
}

export function usePlatform(): PlatformValue {
  const value = useContext(PlatformContext);
  if (!value) throw new Error('usePlatform must be used inside <PlatformProvider>');
  return value;
}
