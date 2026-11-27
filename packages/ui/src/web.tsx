import type { CSSProperties, ReactNode } from 'react';
import { mark, underlineArrow } from './logo';
import { colors, font, radius } from './tokens';

export interface MarkProps {
  /** Height in px. Width follows the 40:66 ratio. */
  size?: number;
  color?: string;
  title?: string;
}

/** The «3» on its own. */
export function Be3liMark({ size = 32, color = colors.brand, title }: MarkProps) {
  return (
    <svg
      viewBox={mark.viewBox}
      height={size}
      width={(size * mark.width) / mark.height}
      fill="none"
      stroke={color}
      strokeWidth={mark.strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      style={{ display: 'block', flex: 'none' }}
    >
      <path d={mark.path} />
    </svg>
  );
}

export interface LogoProps {
  /** Font size of the wordmark in px. */
  size?: number;
  /** Colour of the letters. The «3» stays orange unless `markColor` is given. */
  color?: string;
  markColor?: string;
  /** Adds «بيعلي» with its arrow underneath (the primary lockup). */
  withArabic?: boolean;
}

/** Wordmark: be + «3» + li. Always laid out left-to-right, even on RTL pages. */
export function Be3liLogo({
  size = 28,
  color = colors.ink,
  markColor = colors.brand,
  withArabic = false,
}: LogoProps) {
  const letters: CSSProperties = {
    // Inherits the page font (Readex Pro, loaded by the app).
    fontFamily: 'inherit',
    fontWeight: font.weight.heading,
    fontSize: size,
    lineHeight: 1,
    letterSpacing: '-0.02em',
    color,
  };
  const wordmark = (
    <span
      dir="ltr"
      role="img"
      aria-label="be3li"
      style={{ display: 'inline-flex', alignItems: 'baseline', ...letters }}
    >
      <span aria-hidden>be</span>
      <span aria-hidden style={{ margin: `0 ${size * 0.03}px`, transform: `translateY(${size * 0.16}px)` }}>
        <Be3liMark size={size * 1.12} color={markColor} />
      </span>
      <span aria-hidden>li</span>
    </span>
  );
  if (!withArabic) return wordmark;

  return (
    <span style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: size * 0.3 }}>
      {wordmark}
      <span
        lang="ar"
        dir="rtl"
        style={{ ...letters, fontSize: size * 0.62, letterSpacing: 0, display: 'inline-flex', flexDirection: 'column', alignItems: 'stretch' }}
      >
        بيعلي
        <svg
          viewBox={underlineArrow.viewBox}
          preserveAspectRatio="none"
          height={size * 0.14}
          fill="none"
          stroke={markColor}
          strokeWidth={underlineArrow.strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
          style={{ display: 'block', width: '100%', marginTop: size * 0.04, overflow: 'visible' }}
        >
          <path d={underlineArrow.path} vectorEffect="non-scaling-stroke" />
        </svg>
      </span>
    </span>
  );
}

export interface AppIconProps {
  size?: number;
  /** `buyer`: white «3» on orange. `courier`: orange «3» on ink. */
  variant?: 'buyer' | 'courier';
  children?: ReactNode;
}

/** App icon tile. */
export function Be3liAppIcon({ size = 64, variant = 'buyer' }: AppIconProps) {
  const courier = variant === 'courier';
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: size,
        height: size,
        borderRadius: size * 0.24,
        background: courier ? colors.ink : colors.brand,
        flex: 'none',
      }}
    >
      <Be3liMark size={size * 0.62} color={courier ? colors.brand : colors.white} />
    </span>
  );
}

export { colors, font, radius };
