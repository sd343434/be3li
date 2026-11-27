import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { space, useAuth, useI18n } from '@be3li/mobile-kit';
import type { ListingCard as Card } from '@be3li/shared';
import { ListingCard } from '../features/ListingCard';
import { ListScreen } from '../features/ListScreen';
import { usePlatform } from '../features/platform';

export default function FavoritesScreen() {
  const { t } = useI18n();
  const { api, status } = useAuth();
  const { favoritesVersion } = usePlatform();
  const [items, setItems] = useState<Card[] | null>(null);

  useEffect(() => {
    if (status === 'signedIn') void api.favorites.list().then(setItems).catch(() => setItems([]));
  }, [api, status, favoritesVersion]);

  // Two cards per row.
  const rows = (items ?? []).reduce<Card[][]>((acc, item, i) => (i % 2 ? acc[acc.length - 1].push(item) : acc.push([item]), acc), []);

  return (
    <ListScreen title={t('favorites.title')} loading={items === null} empty={items?.length === 0 ? t('favorites.empty') : null}>
      {rows.map((row) => (
        <View key={row[0].id} style={{ flexDirection: 'row', gap: space.md }}>
          {row.map((item) => (
            <ListingCard key={item.id} listing={item} />
          ))}
          {row.length === 1 ? <View style={{ flex: 1 }} /> : null}
        </View>
      ))}
    </ListScreen>
  );
}
