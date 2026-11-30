import { Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { isSupportedCountry, type CountryCode } from 'libphonenumber-js';
import type { AdminSettings, PublicSettings, Region } from '@be3li/shared';
import { ApiError } from '../common/api-error';
import { normalizeArabic } from '../common/arabic';
import { DEFAULT_REGIONS } from '../common/governorates';
import { ENV, type Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Words that mark content the platform does not carry (food and restaurants).
 * The admin team can replace the list through the `banned_words` setting.
 */
export const DEFAULT_BANNED_WORDS = [
  'مطعم', 'مطاعم', 'وجبة', 'وجبات', 'ساندويش', 'شاورما', 'بيتزا', 'برجر', 'مأكولات', 'حلويات', 'معجنات', 'توصيل طعام',
  'restaurant', 'pizza', 'burger', 'shawarma', 'catering',
];

/** Values used until the admin team sets their own. */
export const DEFAULT_SETTINGS: AdminSettings = {
  country: 'JO',
  regions: DEFAULT_REGIONS,
  currency: 'JOD',
  depositPercent: 10,
  commissionPercent: 0,
  deliveryFeeMode: 'distance',
  deliveryBaseFee: 1.5,
  deliveryFeePerKm: 0.25,
  deliveryFixedFee: 2,
  sameDayExtraFee: 1,
  sameDayEnabled: true,
  sameDayPlatformFee: 0.5,
  courierSharePercent: 80,
  autoAssign: false,
  cardPaymentsEnabled: false,
  cliqAlias: '',
  cliqName: '',
  auctionEntryPercent: 10,
  auctionSellerPercentLow: 5,
  auctionSellerPercentHigh: 3.5,
  auctionBuyerFlatFee: 1,
  auctionBuyerPercentMid: 2.5,
  auctionBuyerPercentHigh: 2,
};

const KEYS: Record<keyof AdminSettings, string> = {
  country: 'country',
  regions: 'regions',
  currency: 'currency',
  depositPercent: 'deposit_percent',
  commissionPercent: 'commission_percent',
  deliveryBaseFee: 'delivery_base_fee',
  deliveryFeePerKm: 'delivery_fee_per_km',
  deliveryFeeMode: 'delivery_fee_mode',
  deliveryFixedFee: 'delivery_fixed_fee',
  sameDayExtraFee: 'same_day_extra_fee',
  courierSharePercent: 'courier_share_percent',
  autoAssign: 'auto_assign',
  sameDayEnabled: 'same_day_enabled',
  sameDayPlatformFee: 'same_day_platform_fee',
  cardPaymentsEnabled: 'card_payments_enabled',
  cliqAlias: 'cliq_alias',
  cliqName: 'cliq_name',
  auctionEntryPercent: 'auction_entry_percent',
  auctionSellerPercentLow: 'auction_seller_percent_low',
  auctionSellerPercentHigh: 'auction_seller_percent_high',
  auctionBuyerFlatFee: 'auction_buyer_flat_fee',
  auctionBuyerPercentMid: 'auction_buyer_percent_mid',
  auctionBuyerPercentHigh: 'auction_buyer_percent_high',
};

type NumericSetting = Exclude<keyof AdminSettings, 'country' | 'regions' | 'currency' | 'deliveryFeeMode' | 'autoAssign' | 'sameDayEnabled' | 'cardPaymentsEnabled' | 'cliqAlias' | 'cliqName'>;

const invalid = (message: string) => new ApiError(400, 'settings_invalid', message);

/** Platform settings stored in the database, so they change without a deploy. */
@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Local phone numbers (written without a country code) are read as this country's. */
  async phoneRegion(): Promise<CountryCode> {
    return (await this.all()).country as CountryCode;
  }

  /** Throws unless `id` is one of the platform's regions. */
  async assertRegion(id: string): Promise<void> {
    if (!(await this.all()).regions.some((r) => r.id === id)) throw new ApiError(400, 'validation_failed', 'Unknown region');
  }

  async all(): Promise<AdminSettings> {
    const rows = await this.prisma.setting.findMany({ where: { key: { in: Object.values(KEYS) } } });
    const stored = new Map(rows.map((r) => [r.key, r.value]));
    const number = (name: NumericSetting) => {
      const value = stored.get(KEYS[name]);
      return typeof value === 'number' && Number.isFinite(value) ? value : DEFAULT_SETTINGS[name];
    };
    const currency = stored.get(KEYS.currency);
    const country = stored.get(KEYS.country);
    const regions = stored.get(KEYS.regions);
    return {
      // Until the admin chooses a country, the one the server was installed for.
      country: typeof country === 'string' ? country : (this.env.defaultPhoneRegion ?? DEFAULT_SETTINGS.country),
      regions: Array.isArray(regions) && regions.length > 0 ? (regions as unknown as Region[]) : DEFAULT_SETTINGS.regions,
      currency: typeof currency === 'string' ? currency : DEFAULT_SETTINGS.currency,
      depositPercent: number('depositPercent'),
      commissionPercent: number('commissionPercent'),
      deliveryBaseFee: number('deliveryBaseFee'),
      deliveryFeePerKm: number('deliveryFeePerKm'),
      deliveryFeeMode: stored.get(KEYS.deliveryFeeMode) === 'fixed' ? 'fixed' : 'distance',
      deliveryFixedFee: number('deliveryFixedFee'),
      sameDayExtraFee: number('sameDayExtraFee'),
      courierSharePercent: number('courierSharePercent'),
      autoAssign: stored.get(KEYS.autoAssign) === true,
      // On unless the admin team turned it off.
      sameDayEnabled: stored.get(KEYS.sameDayEnabled) !== false,
      sameDayPlatformFee: number('sameDayPlatformFee'),
      // Off until a real payment gateway is connected: money comes in by transfer instead.
      cardPaymentsEnabled: stored.get(KEYS.cardPaymentsEnabled) === true,
      cliqAlias: typeof stored.get(KEYS.cliqAlias) === 'string' ? (stored.get(KEYS.cliqAlias) as string) : '',
      cliqName: typeof stored.get(KEYS.cliqName) === 'string' ? (stored.get(KEYS.cliqName) as string) : '',
      auctionEntryPercent: number('auctionEntryPercent'),
      auctionSellerPercentLow: number('auctionSellerPercentLow'),
      auctionSellerPercentHigh: number('auctionSellerPercentHigh'),
      auctionBuyerFlatFee: number('auctionBuyerFlatFee'),
      auctionBuyerPercentMid: number('auctionBuyerPercentMid'),
      auctionBuyerPercentHigh: number('auctionBuyerPercentHigh'),
    };
  }

  /**
   * How a payment will be made. Without a card gateway everything is paid
   * from the wallet, which is filled by a confirmed bank transfer.
   */
  async paymentMethod(requested?: 'card' | 'wallet'): Promise<'card' | 'wallet'> {
    const { cardPaymentsEnabled } = await this.all();
    if (requested === 'card' && !cardPaymentsEnabled) throw new ApiError(400, 'card_unavailable', 'Card payments are not available; pay from the wallet');
    return requested ?? (cardPaymentsEnabled ? 'card' : 'wallet');
  }

  async publicSettings(): Promise<PublicSettings> {
    const { country, regions, currency, depositPercent, deliveryFeeMode, sameDayExtraFee, sameDayEnabled, cardPaymentsEnabled, cliqAlias, cliqName } = await this.all();
    return { country, regions, currency, depositPercent, deliveryFeeMode, sameDayExtraFee, sameDayEnabled, cardPaymentsEnabled, cliqAlias, cliqName };
  }

  async update(input: Partial<AdminSettings>): Promise<AdminSettings> {
    const changes: [string, Prisma.InputJsonValue][] = [];

    if (input.country !== undefined) {
      const code = String(input.country).trim().toUpperCase();
      if (!isSupportedCountry(code)) throw invalid('Unknown country code');
      changes.push([KEYS.country, code]);
    }
    if (input.regions !== undefined) {
      const regions = (Array.isArray(input.regions) ? input.regions : []).map((r) => ({ id: String(r?.id ?? '').trim(), ar: String(r?.ar ?? '').trim(), en: String(r?.en ?? '').trim() }));
      const ok = (r: Region) => /^[a-z0-9][a-z0-9-]{0,39}$/.test(r.id) && r.ar.length >= 1 && r.ar.length <= 60 && r.en.length >= 1 && r.en.length <= 60;
      if (regions.length < 1 || regions.length > 100 || !regions.every(ok) || new Set(regions.map((r) => r.id)).size !== regions.length) {
        throw invalid('Regions need a unique id and a name in Arabic and English each');
      }
      changes.push([KEYS.regions, regions as unknown as Prisma.InputJsonValue]);
    }

    if (input.currency !== undefined) {
      const code = String(input.currency).trim().toUpperCase();
      // Must be a currency code the apps can actually format.
      try {
        new Intl.NumberFormat('en', { style: 'currency', currency: code });
      } catch {
        throw invalid('Unknown currency code');
      }
      if (!/^[A-Z]{3}$/.test(code)) throw invalid('Unknown currency code');
      changes.push([KEYS.currency, code]);
    }

    const range = (name: NumericSetting, min: number, max: number) => {
      const value = input[name];
      if (value === undefined) return;
      if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
        throw invalid(`${name} must be between ${min} and ${max}`);
      }
      changes.push([KEYS[name], value]);
    };
    // A deposit of 0% would confirm orders with no payment at all.
    range('depositPercent', 1, 100);
    range('commissionPercent', 0, 50);
    range('deliveryBaseFee', 0, 1000);
    range('deliveryFeePerKm', 0, 100);
    range('deliveryFixedFee', 0, 1000);
    range('sameDayExtraFee', 0, 1000);
    range('courierSharePercent', 0, 100);
    range('sameDayPlatformFee', 0, 1000);
    range('auctionEntryPercent', 1, 100);
    range('auctionSellerPercentLow', 0, 50);
    range('auctionSellerPercentHigh', 0, 50);
    range('auctionBuyerFlatFee', 0, 1000);
    range('auctionBuyerPercentMid', 0, 50);
    range('auctionBuyerPercentHigh', 0, 50);
    if (input.sameDayEnabled !== undefined) {
      if (typeof input.sameDayEnabled !== 'boolean') throw invalid('sameDayEnabled must be true or false');
      changes.push([KEYS.sameDayEnabled, input.sameDayEnabled]);
    }
    if (input.cardPaymentsEnabled !== undefined) {
      if (typeof input.cardPaymentsEnabled !== 'boolean') throw invalid('cardPaymentsEnabled must be true or false');
      changes.push([KEYS.cardPaymentsEnabled, input.cardPaymentsEnabled]);
    }
    for (const name of ['cliqAlias', 'cliqName'] as const) {
      const value = input[name];
      if (value === undefined) continue;
      if (typeof value !== 'string' || value.trim().length > 60) throw invalid(`${name} must be a short text`);
      changes.push([KEYS[name], value.trim()]);
    }
    if (input.autoAssign !== undefined) {
      if (typeof input.autoAssign !== 'boolean') throw invalid('autoAssign must be true or false');
      changes.push([KEYS.autoAssign, input.autoAssign]);
    }

    if (input.deliveryFeeMode !== undefined) {
      if (input.deliveryFeeMode !== 'distance' && input.deliveryFeeMode !== 'fixed') throw invalid('Unknown delivery fee mode');
      changes.push([KEYS.deliveryFeeMode, input.deliveryFeeMode]);
    }

    await this.prisma.$transaction(
      changes.map(([key, value]) => this.prisma.setting.upsert({ where: { key }, create: { key, value }, update: { value } })),
    );
    return this.all();
  }

  /** Returns the first banned word found in the text, or null. */
  async findBannedWord(text: string): Promise<string | null> {
    const row = await this.prisma.setting.findUnique({ where: { key: 'banned_words' } });
    const stored = row?.value;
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
