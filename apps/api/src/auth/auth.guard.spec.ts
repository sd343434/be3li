import { assertAllowed } from './auth.guard';

const codeOf = (fn: () => void) => {
  try {
    fn();
    return 'allowed';
  } catch (e) {
    return (e as { getResponse(): { code: string } }).getResponse().code;
  }
};

describe('assertAllowed', () => {
  it('limits a route to the listed roles', () => {
    const rules = { roles: ['admin' as const] };
    expect(codeOf(() => assertAllowed({ role: 'admin', sellerStatus: 'none' }, rules))).toBe('allowed');
    for (const role of ['buyer', 'seller', 'courier'] as const) {
      expect(codeOf(() => assertAllowed({ role, sellerStatus: 'approved' }, rules))).toBe('forbidden');
    }
  });

  it('lets only approved sellers publish', () => {
    const rules = { approvedSeller: true };
    expect(codeOf(() => assertAllowed({ role: 'seller', sellerStatus: 'approved' }, rules))).toBe('allowed');
    for (const sellerStatus of ['none', 'pending', 'rejected', 'suspended'] as const) {
      expect(codeOf(() => assertAllowed({ role: 'seller', sellerStatus }, rules))).toBe('seller_not_approved');
    }
    // An approved status alone is not enough without the seller role.
    expect(codeOf(() => assertAllowed({ role: 'buyer', sellerStatus: 'approved' }, rules))).toBe('seller_not_approved');
    expect(codeOf(() => assertAllowed({ role: 'admin', sellerStatus: 'none' }, rules))).toBe('seller_not_approved');
  });

  it('allows everyone when a route has no rules', () => {
    expect(codeOf(() => assertAllowed({ role: 'buyer', sellerStatus: 'none' }, {}))).toBe('allowed');
  });
});
