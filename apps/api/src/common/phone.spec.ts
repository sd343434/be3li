import { normalizePhone, toAsciiDigits } from './phone';

describe('normalizePhone', () => {
  it('keeps a valid international number in E.164', () => {
    expect(normalizePhone('+962 7 9000 0001')).toBe('+962790000001');
  });

  it('accepts the 00 prefix and Arabic-Indic digits', () => {
    expect(normalizePhone('00962790000001')).toBe('+962790000001');
    expect(normalizePhone('+٩٦٢٧٩٠٠٠٠٠٠١')).toBe('+962790000001');
  });

  it('accepts a local number only when a default region is configured', () => {
    expect(normalizePhone('0790000001')).toBeNull();
    expect(normalizePhone('0790000001', 'JO')).toBe('+962790000001');
  });

  it('rejects junk and impossible numbers', () => {
    expect(normalizePhone('')).toBeNull();
    expect(normalizePhone('abc')).toBeNull();
    expect(normalizePhone('+1')).toBeNull();
    expect(normalizePhone('+96279')).toBeNull();
  });

  it('maps both Arabic digit sets to ASCII', () => {
    expect(toAsciiDigits('٠١٢٣٤٥٦٧٨٩')).toBe('0123456789');
    expect(toAsciiDigits('۰۱۲۳۴۵۶۷۸۹')).toBe('0123456789');
  });
});
