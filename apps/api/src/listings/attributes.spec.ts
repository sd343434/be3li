import type { AttributeField } from '@be3li/shared';
import { validateAttributes } from './attributes';

const schema: AttributeField[] = [
  { key: 'make', labelAr: 'الشركة', labelEn: 'Make', type: 'text', required: true },
  { key: 'year', labelAr: 'السنة', labelEn: 'Year', type: 'number', required: true },
  { key: 'mileage', labelAr: 'الكيلومترات', labelEn: 'Mileage', type: 'number', unit: 'km' },
  { key: 'fuel', labelAr: 'الوقود', labelEn: 'Fuel', type: 'select', options: [
    { value: 'petrol', labelAr: 'بنزين', labelEn: 'Petrol' },
    { value: 'diesel', labelAr: 'ديزل', labelEn: 'Diesel' },
  ] },
];

describe('validateAttributes', () => {
  it('keeps defined fields, converts numbers, and drops anything else', () => {
    const result = validateAttributes(schema, { make: ' Toyota ', year: '2019', fuel: 'diesel', hacked: true, mileage: '' });
    expect(result).toEqual({ ok: true, value: { make: 'Toyota', year: 2019, fuel: 'diesel' } });
  });

  it.each([
    ['a missing required field', { year: 2019 }],
    ['a blank required text', { make: '   ', year: 2019 }],
    ['a non-numeric number', { make: 'Kia', year: 'new' }],
    ['a negative number', { make: 'Kia', year: -1 }],
    ['an unknown option', { make: 'Kia', year: 2019, fuel: 'water' }],
  ])('rejects %s', (_name, input) => {
    expect(validateAttributes(schema, input).ok).toBe(false);
  });

  it('accepts nothing at all when the category defines no fields', () => {
    expect(validateAttributes([], { anything: 1 })).toEqual({ ok: true, value: {} });
    expect(validateAttributes([], undefined)).toEqual({ ok: true, value: {} });
  });
});
