import type { Locale } from './types';

/**
 * Formats a decimal price string for display. With no currency set yet, only
 * the number is shown. Digits stay Latin in Arabic, as elsewhere in the app.
 */
export function formatPrice(price: string | number, currency: string | null | undefined, locale: Locale): string {
  const value = Number(price);
  if (!Number.isFinite(value)) return String(price);
  const lang = locale === 'ar' ? 'ar-u-nu-latn' : 'en';
  if (currency) {
    try {
      return new Intl.NumberFormat(lang, { style: 'currency', currency, maximumFractionDigits: 3, minimumFractionDigits: 0 }).format(value);
    } catch {
      // Unknown currency code: fall through to the plain number.
    }
  }
  return new Intl.NumberFormat(lang, { maximumFractionDigits: 3 }).format(value);
}
