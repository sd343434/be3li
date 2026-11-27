import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useAuth, useI18n } from '@be3li/mobile-kit';
import { formatPrice, type CategoryNode } from '@be3li/shared';

interface PlatformValue {
  categories: CategoryNode[];
  /** Formats a price with the platform currency (plain number until one is set). */
  price(value: string | number): string;
  isFavorite(listingId: string): boolean;
  toggleFavorite(listingId: string): Promise<void>;
  /** Bumped when favorites change, so lists can refresh. */
  favoritesVersion: number;
}

const PlatformContext = createContext<PlatformValue | null>(null);

/** Things every screen shares: categories, currency and the user's favorites. */
export function PlatformProvider({ children }: { children: ReactNode }) {
  const { api, status } = useAuth();
  const { locale } = useI18n();
  const [categories, setCategories] = useState<CategoryNode[]>([]);
  const [currency, setCurrency] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<Set<string>>(new Set());
  const [favoritesVersion, setVersion] = useState(0);

  useEffect(() => {
    void api.categories().then(setCategories).catch(() => undefined);
    void api.settings().then((s) => setCurrency(s.currency)).catch(() => undefined);
  }, [api]);

  useEffect(() => {
    if (status !== 'signedIn') return setFavorites(new Set());
    void api.favorites.ids().then((ids) => setFavorites(new Set(ids))).catch(() => undefined);
  }, [api, status]);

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
      price: (v) => formatPrice(v, currency, locale),
      isFavorite: (id) => favorites.has(id),
      toggleFavorite,
      favoritesVersion,
    }),
    [categories, currency, locale, favorites, toggleFavorite, favoritesVersion],
  );
  return <PlatformContext.Provider value={value}>{children}</PlatformContext.Provider>;
}

export function usePlatform(): PlatformValue {
  const value = useContext(PlatformContext);
  if (!value) throw new Error('usePlatform must be used inside <PlatformProvider>');
  return value;
}
