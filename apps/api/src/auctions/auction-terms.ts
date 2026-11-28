import { Prisma } from '@prisma/client';
import type { AuctionInput } from '@be3li/shared';
import { ApiError } from '../common/api-error';

export const DURATION_DAYS = [1, 3, 7, 14];
const DAY_MS = 24 * 60 * 60 * 1000;

export const invalid = (message: string) => new ApiError(400, 'auction_invalid', message);

export function money(value: string | number | undefined, what: string): Prisma.Decimal {
  let amount: Prisma.Decimal;
  try {
    amount = new Prisma.Decimal(value ?? '');
  } catch {
    throw invalid(`${what} must be a number`);
  }
  if (!amount.isFinite() || amount.lte(0) || amount.gte('100000000000') || amount.decimalPlaces() > 3) {
    throw invalid(`${what} must be a positive amount with at most 3 decimals`);
  }
  return amount;
}

/** Checks an auction's terms and turns them into the row to store. */
export function auctionTerms(input: AuctionInput | undefined, now = new Date()) {
  if (!input || typeof input !== 'object') throw invalid('An auction needs a start price, an increment and a duration');
  const startPrice = money(input.startPrice, 'Start price');
  const minIncrement = money(input.minIncrement, 'Minimum increment');
  const buyNowPrice = input.buyNowPrice === undefined || input.buyNowPrice === null || input.buyNowPrice === '' ? null : money(input.buyNowPrice, 'Buy-now price');
  if (buyNowPrice && buyNowPrice.lte(startPrice)) throw invalid('The buy-now price must be above the start price');
  if (!DURATION_DAYS.includes(input.durationDays)) throw invalid('Choose a duration of 1, 3, 7 or 14 days');
  const requested = input.startsAt ? new Date(input.startsAt) : now;
  if (Number.isNaN(requested.getTime())) throw invalid('Invalid start time');
  // A start in the past means "now"; a start too far ahead is refused.
  const startsAt = requested < now ? now : requested;
  if (startsAt.getTime() - now.getTime() > 30 * DAY_MS) throw invalid('An auction can be scheduled up to 30 days ahead');
  return {
    startPrice,
    minIncrement,
    buyNowPrice,
    startsAt,
    endsAt: new Date(startsAt.getTime() + input.durationDays * DAY_MS),
    status: startsAt <= now ? ('live' as const) : ('scheduled' as const),
  };
}
