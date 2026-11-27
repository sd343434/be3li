import type { User as DbUser } from '@prisma/client';
import type { User } from '@be3li/shared';

export function toUserDto(user: DbUser): User {
  return {
    id: user.id,
    phone: user.phone,
    name: user.name,
    role: user.role,
    sellerStatus: user.sellerStatus,
    businessName: user.businessName,
    commissionPercent: user.commissionPercent?.toNumber() ?? null,
    locale: user.locale,
    isActive: user.isActive,
    createdAt: user.createdAt.toISOString(),
  };
}
