/**
 * Makes Arabic text comparable for search: drops diacritics and tatweel, and
 * folds letter variants people type interchangeably
 * (أ إ آ ٱ → ا، ة → ه، ى → ي، ؤ → و، ئ → ي). Also lowercases Latin text and
 * maps Arabic-Indic digits to ASCII.
 */
export function normalizeArabic(input: string): string {
  return input
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/\s+/g, ' ')
    .trim();
}

/** Search terms of a query, normalized, without empties. */
export function searchTerms(query: string): string[] {
  return normalizeArabic(query).split(' ').filter(Boolean).slice(0, 8);
}
