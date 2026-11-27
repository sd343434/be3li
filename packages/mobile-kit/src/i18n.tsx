import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createTranslator, DEFAULT_LOCALE, isRtl, type Locale, type Translator } from '@be3li/shared';
import { storage } from './storage';

const LOCALE_KEY = 'be3li.locale';

interface I18nValue {
  locale: Locale;
  rtl: boolean;
  t: Translator;
  setLocale(locale: Locale): void;
  /** Text alignment for the reading direction. */
  textAlign: 'right' | 'left';
}

const I18nContext = createContext<I18nValue | null>(null);

/**
 * Arabic first. The layout direction is applied with the `direction` style at
 * the root of each screen, so switching language needs no app restart.
 */
export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(DEFAULT_LOCALE);

  useEffect(() => {
    void storage.get(LOCALE_KEY).then((saved) => {
      if (saved === 'ar' || saved === 'en') setLocaleState(saved);
    });
  }, []);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    void storage.set(LOCALE_KEY, next);
  }, []);

  const value = useMemo<I18nValue>(() => {
    const rtl = isRtl(locale);
    return { locale, rtl, t: createTranslator(locale), setLocale, textAlign: rtl ? 'right' : 'left' };
  }, [locale, setLocale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error('useI18n must be used inside <I18nProvider>');
  return value;
}
