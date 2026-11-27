import { Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { mark } from './logo';
import { colors, font } from './tokens';

export interface MarkProps {
  /** Height in px. Width follows the 40:66 ratio. */
  size?: number;
  color?: string;
}

/** The «3» on its own. */
export function Be3liMark({ size = 32, color = colors.brand }: MarkProps) {
  return (
    <Svg viewBox={mark.viewBox} height={size} width={(size * mark.width) / mark.height} fill="none">
      <Path
        d={mark.path}
        stroke={color}
        strokeWidth={mark.strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export interface LogoProps {
  size?: number;
  color?: string;
  markColor?: string;
  /** Loaded font family name for the bold weight. */
  fontFamily?: string;
}

/** Wordmark: be + «3» + li. Always left-to-right, even in an RTL layout. */
export function Be3liLogo({
  size = 28,
  color = colors.ink,
  markColor = colors.brand,
  fontFamily = font.family,
}: LogoProps) {
  const letters = { fontFamily, fontSize: size, lineHeight: size * 1.25, color, letterSpacing: -0.5 };
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel="be3li"
      style={{ flexDirection: 'row', alignItems: 'flex-end', direction: 'ltr' }}
    >
      <Text style={letters}>be</Text>
      <View style={{ marginHorizontal: size * 0.03, marginBottom: size * 0.02 }}>
        <Be3liMark size={size * 1.12} color={markColor} />
      </View>
      <Text style={letters}>li</Text>
    </View>
  );
}

export interface AppIconProps {
  size?: number;
  /** `buyer`: white «3» on orange. `courier`: orange «3» on ink. */
  variant?: 'buyer' | 'courier';
}

export function Be3liAppIcon({ size = 64, variant = 'buyer' }: AppIconProps) {
  const courier = variant === 'courier';
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.24,
        backgroundColor: courier ? colors.ink : colors.brand,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Be3liMark size={size * 0.62} color={courier ? colors.brand : colors.white} />
    </View>
  );
}
