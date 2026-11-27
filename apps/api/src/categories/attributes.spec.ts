import { SEED_CATEGORIES } from '../../prisma/categories.seed';
import { parseAttributesSchema } from './attributes';

const field = (over: object = {}) => ({ key: 'year', labelAr: 'سنة الصنع', labelEn: 'Year', type: 'number', ...over });

describe('parseAttributesSchema', () => {
  it('accepts a valid schema and drops unknown properties', () => {
    const result = parseAttributesSchema([
      field({ unit: 'km', required: true, extra: 'x' }),
      { key: 'fuel', labelAr: 'الوقود', labelEn: 'Fuel', type: 'select', options: [
        { value: 'petrol', labelAr: 'بنزين', labelEn: 'Petrol' },
        { value: 'diesel', labelAr: 'ديزل', labelEn: 'Diesel' },
      ] },
    ]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value[0]).toEqual({ key: 'year', labelAr: 'سنة الصنع', labelEn: 'Year', type: 'number', unit: 'km', required: true });
      expect(result.value[1].options).toHaveLength(2);
    }
  });

  it.each([
    ['not a list', {}],
    ['bad key', [field({ key: 'Year!' })]],
    ['duplicate key', [field(), field()]],
    ['missing English label', [field({ labelEn: ' ' })]],
    ['unknown type', [field({ type: 'date' })]],
    ['unit on a text field', [field({ type: 'text', unit: 'km' })]],
    ['select without options', [field({ type: 'select' })]],
    ['select with one option', [field({ type: 'select', options: [{ value: 'a', labelAr: 'أ', labelEn: 'A' }] })]],
    ['repeated option', [field({ type: 'select', options: [{ value: 'a', labelAr: 'أ', labelEn: 'A' }, { value: 'a', labelAr: 'ب', labelEn: 'B' }] })]],
    ['options on a number field', [field({ options: [] })]],
  ])('rejects %s', (_name, input) => {
    expect(parseAttributesSchema(input).ok).toBe(false);
  });
});

describe('seed categories', () => {
  const all = SEED_CATEGORIES.flatMap((c) => [
    { slug: c.slug, nameAr: c.nameAr, nameEn: c.nameEn },
    ...(c.children ?? []).map(([slug, nameAr, nameEn]) => ({ slug, nameAr, nameEn })),
  ]);

  it('have unique, well-formed slugs', () => {
    expect(new Set(all.map((c) => c.slug)).size).toBe(all.length);
    for (const c of all) expect(c.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it('carry valid attribute schemas', () => {
    for (const c of SEED_CATEGORIES) {
      const parsed = parseAttributesSchema(c.attributes ?? []);
      expect(parsed.ok ? '' : `${c.slug}: ${parsed.error}`).toBe('');
    }
  });

  it('mark only real estate as real estate', () => {
    expect(SEED_CATEGORIES.filter((c) => c.isRealEstate).map((c) => c.slug)).toEqual(['real-estate']);
  });

  it('contain no food or restaurant category', () => {
    for (const c of all) {
      expect(`${c.slug} ${c.nameEn}`.toLowerCase()).not.toMatch(/food|restaurant|grocer|meal|drink/);
      expect(c.nameAr).not.toMatch(/أكل|مطاعم|مطعم|طعام|مأكولات|مشروبات|بقالة/);
    }
  });
});
