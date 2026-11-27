import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { mark } from './logo';
import { colors, radius, touch } from './tokens';

const css = readFileSync(join(__dirname, 'tokens.css'), 'utf8');
const cssVar = (name: string) => css.match(new RegExp(`--${name}:\\s*([^;]+);`))?.[1].trim();
const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('design tokens', () => {
  it('match the product document', () => {
    expect(colors.brand).toBe('#FF5B1F');
    expect(colors.brandText).toBe('#C2410C');
    expect(colors.ink).toBe('#121826');
    expect(colors.used).toBe('#12A594');
    expect(colors.auction).toBe('#6D3FE0');
    expect(colors.bg).toBe('#FFF7EE');
    expect(radius).toMatchObject({ button: 14, card: 18, section: 28 });
    expect(touch.min).toBe(44);
  });

  it('tokens.css carries the same values as tokens.ts', () => {
    for (const [name, value] of Object.entries(colors)) {
      expect(cssVar(`color-${kebab(name)}`), name).toBe(value);
    }
    for (const [name, value] of Object.entries(radius)) {
      expect(cssVar(`radius-${name}`), name).toBe(`${value}px`);
    }
    expect(cssVar('touch-min')).toBe('44px');
  });

  it('text pairings are readable (WCAG AA, 4.5:1)', () => {
    const pairs: [string, string][] = [
      [colors.ink, colors.brand], // النص على البرتقالي بلون الحبر
      [colors.brandText, colors.surface], // الأسعار
      [colors.ink, colors.bg],
      [colors.muted, colors.bg],
      [colors.mutedSoft, colors.surface],
      [colors.white, colors.ink],
      [colors.white, colors.usedBadge],
      [colors.white, colors.auction],
      [colors.deliveryText, colors.deliveryBg],
      [colors.usedText, colors.surface],
    ];
    for (const [fg, bg] of pairs) {
      expect(contrast(fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('keeps the approved logo path', () => {
    expect(mark.path).toBe('M7 15 A12 12 0 1 1 19 27 A12 12 0 0 1 19 51 H4 M12 43 L4 51 L12 59');
    expect(mark.viewBox).toBe('0 0 40 66');
    expect(mark.strokeWidth).toBe(7.5);
  });
});
