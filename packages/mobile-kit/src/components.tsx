import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useI18n } from './i18n';
import { colors, fonts, radius, space, touch } from './theme';

type Variant = 'body' | 'muted' | 'label' | 'title' | 'heading';

const TEXT_STYLES: Record<Variant, TextStyle> = {
  body: { fontFamily: fonts.text, fontSize: 16, lineHeight: 26, color: colors.ink },
  muted: { fontFamily: fonts.text, fontSize: 15, lineHeight: 24, color: colors.muted },
  label: { fontFamily: fonts.button, fontSize: 14, lineHeight: 22, color: colors.ink },
  title: { fontFamily: fonts.heading, fontSize: 20, lineHeight: 30, color: colors.ink },
  heading: { fontFamily: fonts.heading, fontSize: 28, lineHeight: 40, color: colors.ink },
};

/** Text in the brand font, aligned to the reading direction. */
export function AppText({ variant = 'body', style, ...props }: TextProps & { variant?: Variant }) {
  const { textAlign, rtl } = useI18n();
  return (
    <Text
      {...props}
      style={[TEXT_STYLES[variant], { textAlign, writingDirection: rtl ? 'rtl' : 'ltr' }, style]}
    />
  );
}

/** Root of a screen: sets the layout direction for everything inside it. */
export function Direction({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { rtl } = useI18n();
  return <View style={[{ flex: 1, direction: rtl ? 'rtl' : 'ltr' }, style]}>{children}</View>;
}

interface ButtonProps {
  label: string;
  onPress(): void;
  /** `brand`: orange with ink text. `ink`: dark with white text. `outline`: bordered. */
  variant?: 'brand' | 'ink' | 'outline' | 'text';
  disabled?: boolean;
  loading?: boolean;
  testID?: string;
}

export function Button({ label, onPress, variant = 'brand', disabled, loading, testID }: ButtonProps) {
  const blocked = disabled || loading;
  const background =
    variant === 'brand' ? colors.brand : variant === 'ink' ? colors.ink : 'transparent';
  // Text on orange is always ink, for contrast.
  const foreground = variant === 'ink' ? colors.white : colors.ink;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!blocked, busy: !!loading }}
      disabled={blocked}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: variant === 'text' ? touch.min : 52,
        paddingHorizontal: space.xl,
        borderRadius: radius.button,
        backgroundColor: background,
        borderWidth: variant === 'outline' ? 1.5 : 0,
        borderColor: colors.ink,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: blocked ? 0.5 : pressed ? 0.85 : 1,
      })}
    >
      {loading ? (
        <ActivityIndicator color={foreground} />
      ) : (
        <Text
          style={{
            fontFamily: fonts.button,
            fontSize: variant === 'text' ? 15 : 17,
            color: variant === 'text' ? colors.muted : foreground,
            textDecorationLine: variant === 'text' ? 'underline' : 'none',
          }}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}

interface FieldProps extends TextInputProps {
  label: string;
  hint?: string;
  /** Phone numbers and codes read left-to-right even in Arabic. */
  ltr?: boolean;
}

export function Field({ label, hint, ltr, style, ...props }: FieldProps) {
  const { textAlign, rtl } = useI18n();
  return (
    <View style={{ gap: space.sm }}>
      <AppText variant="label">{label}</AppText>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.mutedSoft}
        {...props}
        style={[
          {
            minHeight: 52,
            borderRadius: radius.button,
            borderWidth: 1.5,
            borderColor: colors.border,
            backgroundColor: colors.surface,
            paddingHorizontal: space.lg,
            fontFamily: fonts.text,
            fontSize: 17,
            color: colors.ink,
            textAlign: ltr ? (rtl ? 'right' : 'left') : textAlign,
            writingDirection: ltr ? 'ltr' : rtl ? 'rtl' : 'ltr',
          },
          style,
        ]}
      />
      {hint ? <AppText variant="muted" style={{ fontSize: 13, lineHeight: 20 }}>{hint}</AppText> : null}
    </View>
  );
}

/** Inline message under a form: an error, or a neutral notice. */
export function Notice({ text, tone = 'error' }: { text: string; tone?: 'error' | 'info' | 'success' }) {
  const palette = {
    error: { bg: '#FEF3F2', fg: colors.danger },
    info: { bg: colors.deliveryBg, fg: colors.deliveryText },
    success: { bg: '#D6F0EC', fg: colors.usedText },
  }[tone];
  return (
    <View
      accessibilityRole={tone === 'error' ? 'alert' : undefined}
      style={{ backgroundColor: palette.bg, borderRadius: radius.button, padding: space.md }}
    >
      <AppText style={{ color: palette.fg, fontSize: 14, lineHeight: 22 }}>{text}</AppText>
    </View>
  );
}

export function LanguageToggle() {
  const { locale, setLocale } = useI18n();
  const next = locale === 'ar' ? 'en' : 'ar';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={next === 'en' ? 'Switch to English' : 'التحويل للعربية'}
      onPress={() => setLocale(next)}
      style={{
        minHeight: touch.min,
        minWidth: touch.min,
        paddingHorizontal: space.md,
        borderRadius: radius.pill,
        backgroundColor: colors.bg,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ fontFamily: fonts.button, fontSize: 14, color: colors.ink }}>
        {next === 'en' ? 'English' : 'العربية'}
      </Text>
    </Pressable>
  );
}
