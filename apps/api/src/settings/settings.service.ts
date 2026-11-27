import { Injectable } from '@nestjs/common';
import type { PublicSettings } from '@be3li/shared';
import { ApiError } from '../common/api-error';
import { normalizeArabic } from '../common/arabic';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Words that mark content the platform does not carry (food and restaurants).
 * The admin team can replace the list through the `banned_words` setting.
 */
export const DEFAULT_BANNED_WORDS = [
  'مطعم', 'مطاعم', 'وجبة', 'وجبات', 'ساندويش', 'شاورما', 'بيتزا', 'برجر', 'مأكولات', 'حلويات', 'معجنات', 'توصيل طعام',
  'restaurant', 'pizza', 'burger', 'shawarma', 'catering',
];

/** Platform settings stored in the database, so they change without a deploy. */
@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  private async read<T>(key: string): Promise<T | undefined> {
    const row = await this.prisma.setting.findUnique({ where: { key } });
    return row?.value as T | undefined;
  }

  async publicSettings(): Promise<PublicSettings> {
    return { currency: (await this.read<string>('currency')) ?? null };
  }

  async setCurrency(currency: string | null): Promise<PublicSettings> {
    if (currency === null) {
      await this.prisma.setting.deleteMany({ where: { key: 'currency' } });
      return this.publicSettings();
    }
    const code = currency.trim().toUpperCase();
    // Must be a currency code the apps can actually format.
    try {
      new Intl.NumberFormat('en', { style: 'currency', currency: code });
    } catch {
      throw new ApiError(400, 'settings_invalid', 'Unknown currency code');
    }
    if (!/^[A-Z]{3}$/.test(code)) throw new ApiError(400, 'settings_invalid', 'Unknown currency code');
    await this.prisma.setting.upsert({ where: { key: 'currency' }, create: { key: 'currency', value: code }, update: { value: code } });
    return this.publicSettings();
  }

  /** Returns the first banned word found in the text, or null. */
  async findBannedWord(text: string): Promise<string | null> {
    const stored = await this.read<unknown>('banned_words');
    const words = Array.isArray(stored) ? stored.filter((w): w is string => typeof w === 'string') : DEFAULT_BANNED_WORDS;
    const haystack = ` ${normalizeArabic(text)} `;
    for (const word of words) {
      const needle = normalizeArabic(word);
      // Whole words only, so "برجر" does not block an unrelated longer word.
      if (needle && new RegExp(`(^|[^\\p{L}\\p{N}])${needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^\\p{L}\\p{N}]|$)`, 'u').test(haystack)) {
        return word;
      }
    }
    return null;
  }
}
