import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';

const ARABIC_INDIC = '٠١٢٣٤٥٦٧٨٩';
const EASTERN_ARABIC_INDIC = '۰۱۲۳۴۵۶۷۸۹';

/** Users type digits with an Arabic keyboard; map them to ASCII first. */
export function toAsciiDigits(input: string): string {
  return input.replace(/[٠-٩۰-۹]/g, (ch) => {
    const i = ARABIC_INDIC.indexOf(ch);
    return String(i >= 0 ? i : EASTERN_ARABIC_INDIC.indexOf(ch));
  });
}

/**
 * Returns the phone in E.164 (+XXXXXXXX) or null if it is not a valid number.
 * Local-format numbers are only accepted when a default region is configured.
 */
export function normalizePhone(input: string, defaultRegion?: CountryCode): string | null {
  let value = toAsciiDigits(input).trim();
  if (value.startsWith('00')) value = `+${value.slice(2)}`;
  const parsed = parsePhoneNumberFromString(value, defaultRegion);
  if (!parsed || !parsed.isValid()) return null;
  return parsed.number;
}
