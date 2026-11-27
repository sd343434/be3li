import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { AppText, Button, colors, fonts, Icon, Notice, radius, space, touch, useAuth, useI18n } from '@be3li/mobile-kit';
import { ApiClientError, errorKey, type CartLine, type MessageKey } from '@be3li/shared';
import { Badge } from '../features/ListingCard';
import { ListScreen } from '../features/ListScreen';
import { usePlatform } from '../features/platform';

export default function CartScreen() {
  const { t } = useI18n();
  const { api, status } = useAuth();
  const { price, refreshCart, setCheckoutItems } = usePlatform();
  const router = useRouter();
  const [lines, setLines] = useState<CartLine[] | null>(null);
  const [error, setError] = useState<MessageKey | null>(null);

  const load = useCallback(() => {
    if (status !== 'signedIn') return;
    void api.cart.list().then(setLines).catch(() => setLines([]));
    void refreshCart();
  }, [api, status, refreshCart]);
  useFocusEffect(load);

  async function change(line: CartLine, quantity: number) {
    try {
      if (quantity < 1) await api.cart.remove(line.listing.id);
      else await api.cart.set(line.listing.id, quantity);
      setError(null);
    } catch (e) {
      // e.g. not enough stock: say so, and reload to show the true state.
      setError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');
    }
    load();
  }

  const buyable = (lines ?? []).filter((l) => l.available);
  const step = { width: touch.min, height: touch.min, borderRadius: radius.button, backgroundColor: colors.bg, alignItems: 'center' as const, justifyContent: 'center' as const };

  return (
    <ListScreen title={t('cart.title')} loading={lines === null} empty={lines?.length === 0 ? t('cart.empty') : null}>
      {(lines ?? []).map((line) => (
        <View key={line.listing.id} testID="cart-line" style={{ flexDirection: 'row', gap: space.md, padding: space.md, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, opacity: line.available ? 1 : 0.6 }}>
          <Image source={line.listing.coverImageId ? { uri: api.mediaUrl(line.listing.coverImageId) } : undefined} style={{ width: 84, height: 84, borderRadius: radius.button, backgroundColor: colors.bg }} />
          <View style={{ flex: 1, gap: 4 }}>
            <AppText numberOfLines={1} style={{ fontFamily: fonts.button, fontSize: 15 }}>{line.listing.title}</AppText>
            <AppText style={{ fontFamily: fonts.heading, fontSize: 15, color: colors.brandText }}>{price(line.listing.price)}</AppText>
            {line.available ? null : <Badge label={t('cart.unavailable')} tone="danger" />}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              <Pressable accessibilityRole="button" accessibilityLabel={`${t('cart.quantity')} −`} onPress={() => change(line, line.quantity - 1)} style={step}>
                <Icon name="minus" size={18} />
              </Pressable>
              <AppText testID="cart-quantity" style={{ fontFamily: fonts.heading, fontSize: 16, minWidth: 24, textAlign: 'center' }}>{String(line.quantity)}</AppText>
              <Pressable testID="cart-plus" accessibilityRole="button" accessibilityLabel={`${t('cart.quantity')} +`} onPress={() => change(line, line.quantity + 1)} style={step}>
                <Icon name="plus" size={18} />
              </Pressable>
              <View style={{ flex: 1 }} />
              <Pressable testID="cart-remove" accessibilityRole="button" accessibilityLabel={t('cart.remove')} onPress={() => change(line, 0)} style={step}>
                <Icon name="trash" size={18} color={colors.danger} />
              </Pressable>
            </View>
          </View>
        </View>
      ))}
      {error ? <Notice text={t(error)} /> : null}
      <Button
        testID="cart-checkout"
        label={t('cart.checkout')}
        disabled={buyable.length === 0}
        onPress={() => {
          setCheckoutItems(buyable.map((l) => ({ listingId: l.listing.id, quantity: l.quantity })));
          router.push('/checkout');
        }}
      />
    </ListScreen>
  );
}
