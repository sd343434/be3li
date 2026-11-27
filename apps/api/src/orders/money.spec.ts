import { Prisma } from '@prisma/client';
import { deliveryFee, distanceKm, orderAmounts } from './money';

const dec = (v: string | number) => new Prisma.Decimal(v);

describe('order money', () => {
  it('splits a price into deposit now and remaining later', () => {
    const a = orderAmounts({ unitPrice: dec('45.500'), quantity: 2, deliveryFee: dec('3.250'), depositPercent: 10, commissionPercent: 5 });
    expect(a.itemsTotal.toFixed(3)).toBe('91.000');
    expect(a.depositAmount.toFixed(3)).toBe('9.100');
    expect(a.remainingAmount.toFixed(3)).toBe('85.150'); // 91 − 9.1 + 3.25
    expect(a.commissionAmount.toFixed(3)).toBe('4.550');
    expect(a.sellerPayout.toFixed(3)).toBe('86.450');
    // Deposit + remaining is exactly what the buyer pays in total.
    expect(a.depositAmount.add(a.remainingAmount).toFixed(3)).toBe('94.250');
  });

  it('rounds to fils without losing or inventing money', () => {
    const a = orderAmounts({ unitPrice: dec('0.335'), quantity: 1, deliveryFee: dec(0), depositPercent: 10, commissionPercent: 7.5 });
    expect(a.depositAmount.toFixed(3)).toBe('0.034');
    expect(a.depositAmount.add(a.remainingAmount).toFixed(3)).toBe('0.335');
    expect(a.commissionAmount.add(a.sellerPayout).toFixed(3)).toBe('0.335');
  });

  it('takes no commission from the delivery fee', () => {
    const a = orderAmounts({ unitPrice: dec(100), quantity: 1, deliveryFee: dec(50), depositPercent: 10, commissionPercent: 10 });
    expect(a.commissionAmount.toFixed(3)).toBe('10.000');
    expect(a.sellerPayout.toFixed(3)).toBe('90.000');
  });

  it('measures distance and prices delivery by it, rounded up to 0.05', () => {
    const amman = { lat: 31.9539, lng: 35.9106 };
    const irbid = { lat: 32.5556, lng: 35.85 };
    expect(distanceKm(amman, amman)).toBe(0);
    expect(Math.round(distanceKm(amman, irbid))).toBe(67);
    expect(deliveryFee(0, 1.5, 0.25).toFixed(3)).toBe('1.500');
    expect(deliveryFee(10, 1.5, 0.25).toFixed(3)).toBe('4.000');
    expect(deliveryFee(3.3, 1.5, 0.25).toFixed(3)).toBe('2.350'); // 2.325 → 2.35
  });
});
