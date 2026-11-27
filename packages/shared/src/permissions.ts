import type { Role, SellerStatus } from './types';

/** A seller can do everything a buyer can (وثيقة المنتج، القسم 2). */
export function canBuy(user: { role: Role }): boolean {
  return user.role === 'buyer' || user.role === 'seller';
}

/** Publishing is allowed only for approved sellers. The server enforces this too. */
export function canPublish(user: { role: Role; sellerStatus: SellerStatus }): boolean {
  return user.role === 'seller' && user.sellerStatus === 'approved';
}

export function isAdmin(user: { role: Role }): boolean {
  return user.role === 'admin';
}
