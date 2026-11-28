import { Prisma } from '@prisma/client';

const D = Prisma.Decimal;
type Dec = Prisma.Decimal;

/** Rounds to 3 decimals (fils), half up. */
export const money = (value: Dec): Dec => value.toDecimalPlaces(3, D.ROUND_HALF_UP);

export const percentOf = (amount: Dec, percent: number): Dec => money(amount.mul(percent).div(100));

/** Great-circle distance in kilometres between two points. */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Delivery fee = base + per-km rate × distance, rounded up to the next 0.05. */
export function deliveryFee(km: number, base: number, perKm: number): Dec {
  const raw = new D(base).add(new D(perKm).mul(km.toFixed(3)));
  return raw.div('0.05').toDecimalPlaces(0, D.ROUND_UP).mul('0.05').toDecimalPlaces(3);
}

export interface Amounts {
  itemsTotal: Dec;
  deliveryFee: Dec;
  buyerFee: Dec;
  depositAmount: Dec;
  remainingAmount: Dec;
  commissionAmount: Dec;
  sellerPayout: Dec;
}

/**
 * The money of one order.
 * - deposit: a share of the items' price, paid online to confirm the order;
 * - remaining: the rest of the items' price plus the delivery fee;
 * - commission: the platform's share of the items' price (never of the delivery fee);
 * - seller payout: items' price minus commission.
 */
export function orderAmounts(input: {
  itemsTotal: Dec;
  deliveryFee: Dec;
  depositPercent: number;
  commissionPercent: number;
  /** Auction orders: the platform's fee on the buyer. */
  buyerFee?: Dec;
}): Amounts {
  const buyerFee = input.buyerFee ?? new D(0);
  const itemsTotal = money(input.itemsTotal);
  const depositAmount = percentOf(itemsTotal, input.depositPercent);
  const commissionAmount = percentOf(itemsTotal, input.commissionPercent);
  return {
    itemsTotal,
    deliveryFee: input.deliveryFee,
    buyerFee,
    depositAmount,
    remainingAmount: money(itemsTotal.sub(depositAmount).add(input.deliveryFee).add(buyerFee)),
    commissionAmount,
    sellerPayout: money(itemsTotal.sub(commissionAmount)),
  };
}

export interface AuctionFeeRates {
  auctionSellerPercentLow: number;
  auctionSellerPercentHigh: number;
  auctionBuyerFlatFee: number;
  auctionBuyerPercentMid: number;
  auctionBuyerPercentHigh: number;
}

/** The platform's share of an auction sale, from the seller: one rate below 500, a lower one from 500 up. */
export const auctionSellerPercent = (price: Dec, rates: AuctionFeeRates): number =>
  price.lt(500) ? rates.auctionSellerPercentLow : rates.auctionSellerPercentHigh;

/** The platform's fee on an auction's buyer: flat below 100, a share from 100 to 499, a lower share from 500 up. */
export function auctionBuyerFee(price: Dec, rates: AuctionFeeRates): Dec {
  if (price.lt(100)) return money(new D(rates.auctionBuyerFlatFee));
  return percentOf(price, price.lt(500) ? rates.auctionBuyerPercentMid : rates.auctionBuyerPercentHigh);
}
