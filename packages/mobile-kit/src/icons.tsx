import Svg, { Circle, Path } from 'react-native-svg';
import { colors } from './theme';

export type IconName = 'home' | 'reels' | 'plus' | 'auction' | 'account' | 'bell' | 'box' | 'cart' | 'minus' | 'heart' | 'search' | 'sliders' | 'close' | 'image' | 'truck' | 'trash' | 'chevron' | 'back' | 'pin' | 'file' | 'check' | 'shield' | 'chat' | 'star' | 'flag' | 'send' | 'share' | 'chart';

/** Outline icons, 2px stroke on a 24px grid (وثيقة المنتج، القسم 8). */
const PATHS: Record<IconName, string[]> = {
  home: ['M4 11 L12 4 L20 11 V20 H14 V14 H10 V20 H4 Z'],
  reels: ['M5 4 H19 A1 1 0 0 1 20 5 V19 A1 1 0 0 1 19 20 H5 A1 1 0 0 1 4 19 V5 A1 1 0 0 1 5 4 Z', 'M10 9 L15 12 L10 15 Z'],
  plus: ['M12 5 V19', 'M5 12 H19'],
  auction: ['M13 5 L19 11', 'M10 8 L16 14', 'M14.5 6.5 L8.5 12.5', 'M11.5 12.5 L4 20', 'M13 20 H20'],
  account: ['M5 20 A7 7 0 0 1 19 20'],
  bell: ['M6 17 V11 A6 6 0 0 1 18 11 V17 Z', 'M4 17 H20', 'M10 20 H14'],
  cart: ['M4 5 H6.5 L8.5 15 H17.5 L19.5 8 H7.3', 'M9.5 19.2 A0.8 0.8 0 1 0 9.51 19.2', 'M16.5 19.2 A0.8 0.8 0 1 0 16.51 19.2'],
  minus: ['M5 12 H19'],
  heart: ['M12 20 C12 20 4 15 4 9.2 A4.2 4.2 0 0 1 12 7.2 A4.2 4.2 0 0 1 20 9.2 C20 15 12 20 12 20 Z'],
  search: ['M11 18 A7 7 0 1 0 11 4 A7 7 0 0 0 11 18 Z', 'M16.5 16.5 L20 20'],
  sliders: ['M4 7 H14', 'M18 7 H20', 'M4 17 H6', 'M10 17 H20', 'M16 5 V9', 'M8 15 V19'],
  close: ['M6 6 L18 18', 'M18 6 L6 18'],
  image: ['M5 5 H19 V19 H5 Z', 'M5 16 L9.5 11.5 L13 15 L15.5 12.5 L19 16'],
  truck: ['M19 12 H5', 'M11 6 L5 12 L11 18'],
  trash: ['M5 7 H19', 'M9 7 V4 H15 V7', 'M7 7 L8 20 H16 L17 7'],
  chevron: ['M9 6 L15 12 L9 18'],
  back: ['M5 12 H19', 'M13 6 L19 12 L13 18'],
  pin: ['M12 21 C12 21 5 14.5 5 9.5 A7 7 0 0 1 19 9.5 C19 14.5 12 21 12 21 Z', 'M12 7.5 A2.2 2.2 0 1 1 11.99 7.5'],
  file: ['M7 3 H14 L18 7 V21 H7 Z', 'M14 3 V7 H18', 'M10 13 H15', 'M10 17 H15'],
  check: ['M5 12.5 L10 17.5 L19 7'],
  chat: ['M5 5 H19 A1 1 0 0 1 20 6 V16 A1 1 0 0 1 19 17 H10 L5 21 V17 A1 1 0 0 1 4 16 V6 A1 1 0 0 1 5 5 Z'],
  star: ['M12 3.5 L14.6 9 L20.5 9.7 L16.1 13.8 L17.3 19.7 L12 16.8 L6.7 19.7 L7.9 13.8 L3.5 9.7 L9.4 9 Z'],
  flag: ['M6 21 V4', 'M6 4 H18 L15.5 8.5 L18 13 H6'],
  send: ['M4 12 L20 4 L14 20 L11.5 13.5 Z', 'M11.5 13.5 L20 4'],
  share: ['M14 5 L20 11 L14 17', 'M20 11 H10 A6 6 0 0 0 4 17 V19'],
  chart: ['M5 20 V11', 'M12 20 V4', 'M19 20 V14'],
  shield: ['M12 3 L19 6 V11 C19 15.5 16 19 12 21 C8 19 5 15.5 5 11 V6 Z', 'M9 12 L11.2 14.2 L15 10'],
  box: ['M4 8 L12 4 L20 8 V16 L12 20 L4 16 Z', 'M4 8 L12 12 L20 8', 'M12 12 V20'],
};

export function Icon({
  name,
  size = 24,
  color = colors.ink,
  fill = 'none',
}: {
  name: IconName;
  size?: number;
  color?: string;
  /** Fill colour, for a solid heart. */
  fill?: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {PATHS[name].map((d) => (
        <Path key={d} d={d} fill={fill} stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {name === 'account' ? <Circle cx={12} cy={8} r={4} stroke={color} strokeWidth={2} /> : null}
    </Svg>
  );
}
