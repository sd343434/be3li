import { normalizeArabic, searchTerms } from './arabic';

describe('normalizeArabic', () => {
  it('folds hamza forms, taa marbuta and alef maqsura', () => {
    expect(normalizeArabic('أثاث')).toBe(normalizeArabic('اثاث'));
    expect(normalizeArabic('إلكترونيات')).toBe(normalizeArabic('الكترونيات'));
    expect(normalizeArabic('آيفون')).toBe(normalizeArabic('ايفون'));
    expect(normalizeArabic('سيارة')).toBe(normalizeArabic('سياره'));
    expect(normalizeArabic('مستشفى')).toBe(normalizeArabic('مستشفي'));
    expect(normalizeArabic('مسؤول')).toBe(normalizeArabic('مسوول'));
    expect(normalizeArabic('دائرة')).toBe(normalizeArabic('دايره'));
  });

  it('drops diacritics and tatweel, and tidies spaces, case and digits', () => {
    expect(normalizeArabic('كَنَبَة  زاويـــة')).toBe('كنبه زاويه');
    expect(normalizeArabic('  iPhone ١٥ Pro ')).toBe('iphone 15 pro');
  });

  it('splits a query into normalized terms', () => {
    expect(searchTerms('  سيارة   أوتوماتيك ')).toEqual(['سياره', 'اوتوماتيك']);
    expect(searchTerms('   ')).toEqual([]);
  });
});
