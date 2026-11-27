import type { AttributeField, AttributeValues } from '@be3li/shared';

/**
 * Checks a listing's extra fields against its category's definition and returns
 * a clean copy holding only defined fields, or a message saying what is wrong.
 */
export function validateAttributes(
  schema: AttributeField[],
  input: unknown,
): { ok: true; value: AttributeValues } | { ok: false; error: string } {
  const raw = (typeof input === 'object' && input !== null && !Array.isArray(input) ? input : {}) as Record<string, unknown>;
  const value: AttributeValues = {};

  for (const field of schema) {
    const given = raw[field.key];
    const empty = given === undefined || given === null || given === '';
    if (empty) {
      if (field.required) return { ok: false, error: `"${field.labelEn}" is required` };
      continue;
    }
    if (field.type === 'number') {
      const number = typeof given === 'number' ? given : Number(String(given).trim());
      if (!Number.isFinite(number) || number < 0 || number > 1e12) {
        return { ok: false, error: `"${field.labelEn}" must be a number` };
      }
      value[field.key] = number;
    } else if (field.type === 'select') {
      if (!field.options?.some((o) => o.value === given)) {
        return { ok: false, error: `"${field.labelEn}" has an unknown option` };
      }
      value[field.key] = given as string;
    } else {
      const text = String(given).trim();
      if (text.length > 120) return { ok: false, error: `"${field.labelEn}" is too long` };
      if (!text) {
        if (field.required) return { ok: false, error: `"${field.labelEn}" is required` };
        continue;
      }
      value[field.key] = text;
    }
  }
  return { ok: true, value };
}
