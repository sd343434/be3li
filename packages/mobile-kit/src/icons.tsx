import Svg, { Circle, Path } from 'react-native-svg';
import { colors } from './theme';

export type IconName = 'home' | 'reels' | 'plus' | 'auction' | 'account' | 'bell' | 'box';

/** Outline icons, 2px stroke on a 24px grid (وثيقة المنتج، القسم 8). */
const PATHS: Record<IconName, string[]> = {
  home: ['M4 11 L12 4 L20 11 V20 H14 V14 H10 V20 H4 Z'],
  reels: ['M5 4 H19 A1 1 0 0 1 20 5 V19 A1 1 0 0 1 19 20 H5 A1 1 0 0 1 4 19 V5 A1 1 0 0 1 5 4 Z', 'M10 9 L15 12 L10 15 Z'],
  plus: ['M12 5 V19', 'M5 12 H19'],
  auction: ['M13 5 L19 11', 'M10 8 L16 14', 'M14.5 6.5 L8.5 12.5', 'M11.5 12.5 L4 20', 'M13 20 H20'],
  account: ['M5 20 A7 7 0 0 1 19 20'],
  bell: ['M6 17 V11 A6 6 0 0 1 18 11 V17 Z', 'M4 17 H20', 'M10 20 H14'],
  box: ['M4 8 L12 4 L20 8 V16 L12 20 L4 16 Z', 'M4 8 L12 12 L20 8', 'M12 12 V20'],
};

export function Icon({ name, size = 24, color = colors.ink }: { name: IconName; size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {PATHS[name].map((d) => (
        <Path key={d} d={d} stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {name === 'account' ? <Circle cx={12} cy={8} r={4} stroke={color} strokeWidth={2} /> : null}
    </Svg>
  );
}
