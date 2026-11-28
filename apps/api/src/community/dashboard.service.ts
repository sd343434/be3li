import { Injectable } from '@nestjs/common';
import { Prisma, type User } from '@prisma/client';
import type { OrderStatus, SellerDashboard } from '@be3li/shared';
import { PrismaService } from '../prisma/prisma.service';
import { ReviewsService } from './reviews.service';

const zero = new Prisma.Decimal(0);

/** The seller's numbers: sales, orders by state, money due, views and best sellers. */
@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reviews: ReviewsService,
  ) {}

  async forSeller(seller: User): Promise<SellerDashboard> {
    const mine = { sellerId: seller.id };
    const monthAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const [byStatus, completed, completedMonth, held, listings, views, top, rating] = await Promise.all([
      this.prisma.order.groupBy({ by: ['status'], where: { ...mine, status: { not: 'pending_deposit' } }, _count: true }),
      this.prisma.order.aggregate({ where: { ...mine, status: 'completed' }, _sum: { itemsTotal: true, sellerPayout: true, commissionAmount: true }, _count: true }),
      this.prisma.order.aggregate({ where: { ...mine, status: 'completed', updatedAt: { gte: monthAgo } }, _sum: { itemsTotal: true }, _count: true }),
      // Paid for but not yet confirmed by the buyer: on its way to becoming the seller's.
      this.prisma.order.aggregate({ where: { ...mine, fundsStatus: 'held' }, _sum: { sellerPayout: true } }),
      this.prisma.listing.groupBy({ by: ['status'], where: { ...mine, status: { not: 'deleted' } }, _count: true }),
      this.prisma.listing.aggregate({ where: { ...mine, status: { not: 'deleted' } }, _sum: { viewCount: true } }),
      this.prisma.orderItem.groupBy({ by: ['listingId'], where: { order: { ...mine, status: 'completed' } }, _sum: { quantity: true, lineTotal: true }, orderBy: { _sum: { quantity: 'desc' } }, take: 5 }),
      this.reviews.summary(seller.id),
    ]);
    const titles = await this.prisma.listing.findMany({ where: { id: { in: top.map((t) => t.listingId) } }, select: { id: true, title: true, viewCount: true } });
    const count = (status: string) => listings.find((l) => l.status === status)?._count ?? 0;
    return {
      salesTotal: (completed._sum.itemsTotal ?? zero).toFixed(3),
      salesCount: completed._count,
      salesLast30Days: (completedMonth._sum.itemsTotal ?? zero).toFixed(3),
      salesCountLast30Days: completedMonth._count,
      commissionTotal: (completed._sum.commissionAmount ?? zero).toFixed(3),
      earned: (completed._sum.sellerPayout ?? zero).toFixed(3),
      pending: (held._sum.sellerPayout ?? zero).toFixed(3),
      ordersByStatus: Object.fromEntries(byStatus.map((s) => [s.status, s._count])) as Partial<Record<OrderStatus, number>>,
      activeListings: count('active'),
      hiddenListings: count('hidden'),
      views: views._sum.viewCount ?? 0,
      rating,
      topListings: top.map((t) => {
        const listing = titles.find((l) => l.id === t.listingId);
        return { listingId: t.listingId, title: listing?.title ?? '', sold: t._sum.quantity ?? 0, revenue: (t._sum.lineTotal ?? zero).toFixed(3), views: listing?.viewCount ?? 0 };
      }),
    };
  }
}
