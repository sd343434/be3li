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

const PREFIXES = ['وال', 'بال', 'كال', 'فال', 'لل', 'ال'];
const SUFFIXES = ['ات', 'ون', 'ين', 'ان', 'ها', 'هم', 'يه', 'ه', 'ي'];

/**
 * The core of an (already normalized) Arabic word, without the definite
 * article and the common endings — so «السماعات», «سماعه» and «سماعات» all
 * become «سماع» and find each other. Short words are left alone.
 */
export function stemArabic(word: string): string {
  if (!/[\u0621-\u064A]/.test(word)) return word;
  let stem = word;
  const prefix = PREFIXES.find((p) => stem.startsWith(p) && stem.length - p.length >= 3);
  if (prefix) stem = stem.slice(prefix.length);
  const suffix = SUFFIXES.find((x) => stem.endsWith(x) && stem.length - x.length >= 3);
  if (suffix) stem = stem.slice(0, -suffix.length);
  return stem;
}

/** Search terms reduced to their cores, for matching singular against plural. */
export function searchStems(query: string): string[] {
  return searchTerms(query).map(stemArabic);
}
