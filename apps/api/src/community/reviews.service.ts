import { Injectable } from '@nestjs/common';
import type { User } from '@prisma/client';
import type { RatingSummary, Review, ReviewInput } from '@be3li/shared';
import { ApiError } from '../common/api-error';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { hidePhones } from './chats.service';

const invalid = (message: string) => new ApiError(400, 'review_invalid', message);
/** «سارة» → «س***» */
const mask = (name: string | null) => `${(name ?? '').trim().charAt(0) || '•'}***`;

/** Ratings after a completed order: the buyer rates the seller, and the seller rates the buyer. */
@Injectable()
export class ReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async create(user: User, orderId: string, input: ReviewInput): Promise<Review> {
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order || (order.buyerId !== user.id && order.sellerId !== user.id)) throw new ApiError(404, 'not_found', 'Order not found');
    // Only a sale that actually went through can be rated.
    if (order.status !== 'completed') throw new ApiError(409, 'order_state_invalid', 'An order can be rated once it is completed');
    if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) throw invalid('Rate from 1 to 5 stars');
    const comment = hidePhones((input.comment ?? '').trim()).slice(0, 500);
    const asBuyer = order.buyerId === user.id;
    const subjectId = asBuyer ? order.sellerId : order.buyerId;
    if (await this.prisma.review.findUnique({ where: { orderId_authorId: { orderId, authorId: user.id } } })) {
      throw new ApiError(409, 'review_exists', 'You already rated this order');
    }
    const review = await this.prisma.$transaction(async (tx) => {
      const created = await tx.review.create({ data: { orderId, authorId: user.id, subjectId, subjectRole: asBuyer ? 'seller' : 'buyer', rating: input.rating, comment } });
      await this.notifications.notify(subjectId, 'review_received', { number: order.number, orderId }, tx);
      return created;
    });
    return { id: review.id, rating: review.rating, comment: review.comment, author: mask(user.name), createdAt: review.createdAt.toISOString() };
  }

  /** Average and count of what buyers said about a seller (or sellers about a buyer). */
  async summary(userId: string, role: 'seller' | 'buyer' = 'seller'): Promise<RatingSummary> {
    const result = await this.prisma.review.aggregate({ where: { subjectId: userId, subjectRole: role }, _avg: { rating: true }, _count: true });
    return { average: result._avg.rating === null ? null : Math.round(result._avg.rating * 10) / 10, count: result._count };
  }

  /** Public: a seller's rating and latest reviews. */
  async ofSeller(sellerId: string): Promise<RatingSummary & { reviews: Review[] }> {
    const rows = await this.prisma.review.findMany({ where: { subjectId: sellerId, subjectRole: 'seller' }, include: { author: true }, orderBy: { createdAt: 'desc' }, take: 30 });
    return {
      ...(await this.summary(sellerId)),
      reviews: rows.map((r) => ({ id: r.id, rating: r.rating, comment: r.comment, author: mask(r.author.name), createdAt: r.createdAt.toISOString() })),
    };
  }
}
