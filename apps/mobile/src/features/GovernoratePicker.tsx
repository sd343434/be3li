import { View } from 'react-native';
import { AppText, space, useI18n } from '@be3li/mobile-kit';
import { GOVERNORATES } from '@be3li/shared';
import { Chips } from './Chips';

/** Choose one of Jordan's governorates. */
export function GovernoratePicker({ value, onChange, testID }: { value: string | null; onChange(id: string): void; testID: string }) {
  const { t, locale } = useI18n();
  return (
    <View style={{ gap: space.sm }}>
      <AppText variant="label">{t('address.governorate')}</AppText>
      <Chips<string | null>
        wrap
        testID={testID}
        value={value}
        onChange={(id) => id && onChange(id)}
        options={GOVERNORATES.map((g) => ({ value: g.id as string | null, label: locale === 'ar' ? g.ar : g.en }))}
      />
    </View>
  );
}
