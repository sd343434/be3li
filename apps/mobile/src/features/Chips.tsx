import { Pressable, ScrollView, Text, View } from 'react-native';
import { colors, fonts, radius, space, touch } from '@be3li/mobile-kit';

export interface ChipOption<T> {
  value: T;
  label: string;
}

/** A row of choice chips; one is selected. `wrap` lays them on several lines. */
export function Chips<T extends string | null>({
  options,
  value,
  onChange,
  wrap = false,
  testID = 'chip',
}: {
  options: ChipOption<T>[];
  value: T | undefined;
  onChange(value: T): void;
  wrap?: boolean;
  testID?: string;
}) {
  const chips = options.map((option) => {
    const active = option.value === value;
    return (
      <Pressable
        key={String(option.value)}
        testID={testID}
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        onPress={() => onChange(option.value)}
        style={{
          minHeight: touch.min,
          paddingHorizontal: space.lg,
          borderRadius: radius.pill,
          // No fill unless chosen: a thin outline keeps the tap target visible.
          backgroundColor: active ? colors.ink : 'transparent',
          borderWidth: 1,
          borderColor: active ? colors.ink : colors.border,
          justifyContent: 'center',
        }}
      >
        <Text style={{ fontFamily: fonts.button, fontSize: 14, color: active ? colors.white : colors.ink }}>{option.label}</Text>
      </Pressable>
    );
  });
  if (wrap) return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>{chips}</View>;
  return (
    <View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.lg, gap: space.sm }}>
        {chips}
      </ScrollView>
    </View>
  );
}
