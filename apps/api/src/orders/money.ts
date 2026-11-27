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
  unitPrice: Dec;
  itemsTotal: Dec;
  deliveryFee: Dec;
  depositAmount: Dec;
  remainingAmount: Dec;
  commissionAmount: Dec;
  sellerPayout: Dec;
}

/**
 * The money of one order line.
 * - deposit: a share of the item price, paid online to confirm the order;
 * - remaining: the rest of the item price plus the delivery fee;
 * - commission: the platform's share of the item price (never of the delivery fee);
 * - seller payout: item price minus commission.
 */
export function orderAmounts(input: {
  unitPrice: Dec;
  quantity: number;
  deliveryFee: Dec;
  depositPercent: number;
  commissionPercent: number;
}): Amounts {
  const itemsTotal = money(input.unitPrice.mul(input.quantity));
  const depositAmount = percentOf(itemsTotal, input.depositPercent);
  const commissionAmount = percentOf(itemsTotal, input.commissionPercent);
  return {
    unitPrice: input.unitPrice,
    itemsTotal,
    deliveryFee: input.deliveryFee,
    depositAmount,
    remainingAmount: money(itemsTotal.sub(depositAmount).add(input.deliveryFee)),
    commissionAmount,
    sellerPayout: money(itemsTotal.sub(commissionAmount)),
  };
}
