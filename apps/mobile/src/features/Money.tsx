import { View } from 'react-native';
import { AppText, colors, fonts, space } from '@be3li/mobile-kit';

/** One line of a price breakdown. */
export function MoneyRow({ label, value, strong = false, accent = false, testID }: { label: string; value: string; strong?: boolean; accent?: boolean; testID?: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md, paddingVertical: 6 }}>
      <AppText style={{ flexShrink: 1, fontFamily: strong ? fonts.button : fonts.text, fontSize: strong ? 16 : 15, color: strong ? colors.ink : colors.muted }}>{label}</AppText>
      <AppText testID={testID} style={{ fontFamily: strong ? fonts.heading : fonts.button, fontSize: strong ? 17 : 15, color: accent ? colors.brandText : colors.ink }}>{value}</AppText>
    </View>
  );
}
