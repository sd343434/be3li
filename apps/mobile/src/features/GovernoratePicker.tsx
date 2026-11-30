import { View } from 'react-native';
import { AppText, space, useI18n } from '@be3li/mobile-kit';
import { Chips } from './Chips';
import { usePlatform } from './platform';

/** Choose one of the platform's regions. */
export function GovernoratePicker({ value, onChange, testID }: { value: string | null; onChange(id: string): void; testID: string }) {
  const { t, locale } = useI18n();
  const { regions } = usePlatform();
  return (
    <View style={{ gap: space.sm }}>
      <AppText variant="label">{t('address.governorate')}</AppText>
      <Chips<string | null>
        wrap
        testID={testID}
        value={value}
        onChange={(id) => id && onChange(id)}
        options={regions.map((g) => ({ value: g.id as string | null, label: locale === 'ar' ? g.ar : g.en }))}
      />
    </View>
  );
}
