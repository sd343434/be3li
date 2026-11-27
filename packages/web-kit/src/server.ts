import type { Locale } from '@be3li/shared';

// Lives outside the 'use client' modules so server components get the real string.
export const LOCALE_COOKIE = 'be3li_locale';

/** Reads the saved language from the cookie value; Arabic unless English was chosen. */
export function localeFromCookie(value: string | undefined): Locale {
  return value === 'en' ? 'en' : 'ar';
}
