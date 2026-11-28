import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, View } from 'react-native';
import { AppText, colors, Icon, space, useAuth, useI18n } from '@be3li/mobile-kit';
import type { ListingCard as Card } from '@be3li/shared';
import { ListingCard } from '../../features/ListingCard';

/** «المزادات»: كل المزادات المفتوحة، الأقرب انتهاءً أولاً. */
export default function Auctions() {
  const { t } = useI18n();
  const { api } = useAuth();
  const [items, setItems] = useState<Card[] | null>(null);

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

  return (
    <FlatList
      data={items ?? []}
      keyExtractor={(item) => item.id}
      numColumns={2}
      columnWrapperStyle={{ gap: space.md, paddingHorizontal: space.lg }}
      contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
      ListHeaderComponent={
        <View style={{ paddingHorizontal: space.lg, paddingTop: space.lg, gap: space.xs }}>
          <AppText variant="heading" accessibilityRole="header">{t('auction.title')}</AppText>
          <AppText variant="muted" style={{ fontSize: 13, lineHeight: 20 }}>{t('auction.depositNote')}</AppText>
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
      renderItem={({ item, index }) => (
        <>
          <ListingCard listing={item} />
          {items && index === items.length - 1 && items.length % 2 === 1 ? <View style={{ flex: 1 }} /> : null}
        </>
      )}
    />
  );
}
