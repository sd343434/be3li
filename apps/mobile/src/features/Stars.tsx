import { Pressable, View } from 'react-native';
import { AppText, colors, Icon, useI18n } from '@be3li/mobile-kit';

const GOLD = '#F5A623';

/** Five stars: a display when `onChange` is missing, a picker when it is given. */
export function Stars({ value, onChange, size = 18 }: { value: number; onChange?(value: number): void; size?: number }) {
  const { t } = useI18n();
  return (
    <View accessibilityRole={onChange ? 'radiogroup' : 'image'} accessibilityLabel={t('review.stars', { n: value })} style={{ flexDirection: 'row', gap: onChange ? 6 : 2, direction: 'ltr' }}>
      {[1, 2, 3, 4, 5].map((n) => {
        const star = <Icon name="star" size={size} color={n <= Math.round(value) ? GOLD : colors.mutedSoft} fill={n <= Math.round(value) ? GOLD : 'none'} />;
        return onChange ? (
          <Pressable key={n} testID={`star-${n}`} accessibilityRole="radio" accessibilityLabel={t('review.stars', { n })} accessibilityState={{ selected: n === value }} hitSlop={6} onPress={() => onChange(n)}>
            {star}
          </Pressable>
        ) : (
          <View key={n}>{star}</View>
        );
      })}
    </View>
  );
}

/** «4.6 ★ (12 تقييم)» or «بدون تقييمات لسا». */
export function RatingLine({ rating, count }: { rating: number | null; count: number }) {
  const { t } = useI18n();
  if (rating === null) return <AppText variant="muted" style={{ fontSize: 13 }}>{t('review.none')}</AppText>;
  return (
    <View testID="rating-line" style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <Stars value={rating} size={15} />
      <AppText style={{ fontSize: 13 }}>{`${rating} · ${t('review.count', { count })}`}</AppText>
    </View>
  );
}
