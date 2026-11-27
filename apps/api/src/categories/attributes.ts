import type { AttributeField } from '@be3li/shared';

const KEY = /^[a-z][a-z0-9_]{0,39}$/;
const isText = (v: unknown, max: number): v is string =>
  typeof v === 'string' && v.trim().length > 0 && v.length <= max;

/**
 * Checks an attributes schema sent by the admin panel and returns a clean copy,
 * or a message saying what is wrong.
 */
export function parseAttributesSchema(input: unknown): { ok: true; value: AttributeField[] } | { ok: false; error: string } {
  if (!Array.isArray(input)) return { ok: false, error: 'attributesSchema must be a list' };
  if (input.length > 30) return { ok: false, error: 'A category can have at most 30 fields' };

  const seen = new Set<string>();
  const value: AttributeField[] = [];
  for (const raw of input) {
    if (typeof raw !== 'object' || raw === null) return { ok: false, error: 'Each field must be an object' };
    const f = raw as Record<string, unknown>;
    if (typeof f.key !== 'string' || !KEY.test(f.key)) {
      return { ok: false, error: `Invalid field key "${String(f.key)}" (use lowercase letters, digits, _)` };
    }
    if (seen.has(f.key)) return { ok: false, error: `Duplicate field key "${f.key}"` };
    seen.add(f.key);
    if (!isText(f.labelAr, 60) || !isText(f.labelEn, 60)) {
      return { ok: false, error: `Field "${f.key}" needs an Arabic and an English label` };
    }
    if (f.type !== 'text' && f.type !== 'number' && f.type !== 'select') {
      return { ok: false, error: `Field "${f.key}" has an unknown type` };
    }
    const field: AttributeField = {
      key: f.key,
      labelAr: f.labelAr.trim(),
      labelEn: f.labelEn.trim(),
      type: f.type,
      ...(f.required === true ? { required: true } : {}),
    };
    if (f.unit !== undefined) {
      if (f.type !== 'number' || !isText(f.unit, 12)) return { ok: false, error: `Field "${f.key}" has an invalid unit` };
      field.unit = f.unit.trim();
    }
    if (f.type === 'select') {
      if (!Array.isArray(f.options) || f.options.length < 2 || f.options.length > 60) {
        return { ok: false, error: `Field "${f.key}" needs between 2 and 60 options` };
      }
      const values = new Set<string>();
      field.options = [];
      for (const o of f.options as Record<string, unknown>[]) {
        if (typeof o !== 'object' || o === null || typeof o.value !== 'string' || !KEY.test(o.value)) {
          return { ok: false, error: `Field "${f.key}" has an invalid option value` };
        }
        if (values.has(o.value)) return { ok: false, error: `Field "${f.key}" repeats option "${o.value}"` };
        values.add(o.value);
        if (!isText(o.labelAr, 60) || !isText(o.labelEn, 60)) {
          return { ok: false, error: `Option "${o.value}" needs an Arabic and an English label` };
        }
        field.options.push({ value: o.value, labelAr: o.labelAr.trim(), labelEn: o.labelEn.trim() });
      }
    } else if (f.options !== undefined) {
      return { ok: false, error: `Field "${f.key}" is not a select and cannot have options` };
    }
    value.push(field);
  }
  return { ok: true, value };
}
