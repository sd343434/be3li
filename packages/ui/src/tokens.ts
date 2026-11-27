/**
 * هوية بيعلي — Design tokens (وثيقة المنتج، القسم 8).
 * مصدر واحد للويب والموبايل. tokens.css لازم يبقى مطابق (في اختبار بيتأكد).
 */
export const colors = {
  /** اللون الأساسي، سوق الجديد، زر «اشترِ». النص فوقه دائماً بلون الحبر. */
  brand: '#FF5B1F',
  /** نص برتقالي على أبيض (الأسعار). */
  brandText: '#C2410C',
  /** النصوص، الأزرار الأساسية، الريلز. */
  ink: '#121826',
  /** سوق المستعمل. */
  used: '#12A594',
  usedText: '#0B5F55',
  /** خلفية شارة «مستعمل» (نص أبيض). */
  usedBadge: '#0E8577',
  /** المزادات فقط. */
  auction: '#6D3FE0',
  /** خلفية الشاشات: أبيض. */
  screen: '#FFFFFF',
  /** الكريمي: للبطاقات والأقسام الهادئة فوق الأبيض، مش لخلفية الشاشة. */
  bg: '#FFF7EE',
  /** البطاقات. */
  surface: '#FFFFFF',
  muted: '#4B5563',
  mutedSoft: '#6B7280',
  /** شارة «توصيل بيعلي». */
  deliveryBg: '#FFF1E8',
  deliveryText: '#9A3412',
  border: '#EADFD2',
  danger: '#B42318',
  white: '#FFFFFF',
} as const;

export const font = {
  family: 'Readex Pro',
  /** Fallbacks for the web while the font loads. */
  stack: "'Readex Pro', system-ui, -apple-system, 'Segoe UI', Tahoma, sans-serif",
  weight: { text: 400, button: 600, heading: 700 },
} as const;

export const radius = { button: 14, card: 18, section: 28, pill: 999 } as const;

export const touch = { min: 44 } as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const tokens = { colors, font, radius, touch, space } as const;

export type ColorToken = keyof typeof colors;
