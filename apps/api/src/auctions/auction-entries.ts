import { Inject, Injectable, Logger } from '@nestjs/common';
import { Prisma, type Auction, type AuctionEntry, type Order, type User } from '@prisma/client';
import type { PaymentMethod } from '@be3li/shared';
import { ApiError } from '../common/api-error';
import { PAYMENT_PROVIDER, type PaymentProvider } from '../payments/payment.provider';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { WalletService } from '../wallet/wallet.service';

type Tx = Prisma.TransactionClient;

/** Entering an auction costs this share of its start price. */
export const ENTRY_PERCENT = 10;

export const entryFee = (auction: Pick<Auction, 'startPrice'>) =>
  auction.startPrice.mul(ENTRY_PERCENT).div(100).toDecimalPlaces(3, Prisma.Decimal.ROUND_HALF_UP);

/**
 * The entry fee: paid once to bid in an auction, returned to everyone who did
 * not win and to a winner whose order completes — and kept by the platform
 * when the winner does not pay within the hour or cancels the order.
 */
@Injectable()
export class AuctionEntries {
  private readonly logger = new Logger('AuctionEntries');

  constructor(
    private readonly prisma: PrismaService,
    private readonly wallet: WalletService,
    private readonly settings: SettingsService,
    @Inject(PAYMENT_PROVIDER) private readonly payments: PaymentProvider,
  ) {}

  async entered(tx: Tx, auctionId: string, userId: string): Promise<boolean> {
    return (await tx.auctionEntry.count({ where: { auctionId, userId } })) > 0;
  }

  /** Pays the fee. Paying twice is impossible: one entry per bidder per auction. */
  async join(user: User, auctionId: string, method: PaymentMethod = 'card'): Promise<void> {
    if (user.role !== 'buyer' && user.role !== 'seller') throw new ApiError(403, 'forbidden', 'Only buyers can enter an auction');
    const auction = await this.prisma.auction.findUnique({ where: { id: auctionId }, include: { listing: true } });
    if (!auction || auction.listing.status !== 'active') throw new ApiError(404, 'not_found', 'Auction not found');
    if (auction.listing.sellerId === user.id) throw new ApiError(403, 'own_auction', 'You cannot enter your own auction');
    if ((auction.status !== 'live' && auction.status !== 'scheduled') || auction.endsAt <= new Date()) {
      throw new ApiError(409, 'auction_not_live', 'This auction is not open');
    }
    if (await this.entered(this.prisma, auctionId, user.id)) return;
    const amount = entryFee(auction);
    const { currency } = await this.settings.all();
    const already = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

    if (method === 'wallet') {
      try {
        await this.prisma.$transaction(async (tx) => {
          await tx.auctionEntry.create({ data: { auctionId, userId: user.id, amount, provider: 'wallet' } });
          await this.wallet.move(tx, user.id, amount.neg(), 'auction_entry', { note: auction.listing.title });
        });
      } catch (e) {
        if (!already(e)) throw e;
      }
      return;
    }
    const charge = await this.payments.charge({ amount: amount.toFixed(3), currency, reference: `auction-${auctionId}-entry` });
    if (!charge.ok) throw new ApiError(402, 'payment_failed', charge.reason);
    try {
      await this.prisma.auctionEntry.create({ data: { auctionId, userId: user.id, amount, provider: this.payments.name, providerRef: charge.ref } });
    } catch (e) {
      // Entered twice at the same moment, or the database failed: this charge is returned.
      await this.payments.refund({ chargeRef: charge.ref, amount: amount.toFixed(3), currency }).catch((err) => this.logger.error(`Entry refund failed: ${err}`));
      if (!already(e)) throw e;
    }
  }

  /** Gives one held fee back the way it was paid. */
  private async giveBack(tx: Tx, entry: AuctionEntry, title: string): Promise<void> {
    const moved = await tx.auctionEntry.updateMany({ where: { id: entry.id, status: 'held' }, data: { status: 'refunded', settledAt: new Date() } });
    if (moved.count === 0) return;
    if (entry.provider === 'wallet') {
      await this.wallet.move(tx, entry.userId, entry.amount, 'auction_entry_refund', { note: title });
    } else if (entry.providerRef) {
      const { currency } = await this.settings.all();
      await this.payments.refund({ chargeRef: entry.providerRef, amount: entry.amount.toFixed(3), currency });
    }
  }

  /** Returns every fee still held for this auction, except (optionally) one bidder's. */
  async refundAll(tx: Tx, auctionId: string, exceptUserId?: string): Promise<void> {
    const auction = await tx.auction.findUniqueOrThrow({ where: { id: auctionId }, include: { listing: { select: { title: true } } } });
    const held = await tx.auctionEntry.findMany({ where: { auctionId, status: 'held', ...(exceptUserId ? { userId: { not: exceptUserId } } : {}) } });
    for (const entry of held) await this.giveBack(tx, entry, auction.listing.title);
  }

  /** The bidder walked away from a win: the platform keeps the fee. */
  async forfeit(tx: Tx, auctionId: string, userId: string): Promise<boolean> {
    const moved = await tx.auctionEntry.updateMany({ where: { auctionId, userId, status: 'held' }, data: { status: 'forfeited', settledAt: new Date() } });
    return moved.count > 0;
  }

  /** The deposit was paid: the auction is sold, and everyone else gets their fee back. */
  async sold(tx: Tx, auctionId: string, winnerId: string): Promise<void> {
    await this.refundAll(tx, auctionId, winnerId);
  }

  /**
   * The winner's order reached its end. Completed: the fee comes back. Called
   * off: the fee comes back unless the winner is the one who cancelled, and the
   * auction goes to the next highest bidder.
   */
  async orderEnded(tx: Tx, order: Order, status: 'completed' | 'cancelled' | 'returned', actorId: string): Promise<void> {
    if (!order.auctionId) return;
    const auction = await tx.auction.findUnique({ where: { id: order.auctionId } });
    if (!auction || auction.status !== 'sold' || auction.winnerId !== order.buyerId) return;
    if (status === 'completed') return this.refundAll(tx, auction.id);

    const walkedAway = status === 'cancelled' && actorId === order.buyerId;
    if (walkedAway) await this.forfeit(tx, auction.id, order.buyerId);
    else await this.refundAll(tx, auction.id);
    // Back on offer: the clock's next pass hands it to the next highest bidder.
    await tx.auction.update({
      where: { id: auction.id },
      data: { status: 'awaiting_payment', winnerId: null, offeredToId: null, offeredAmount: null, offerExpiresAt: new Date(), passedOver: { push: order.buyerId } },
    });
  }
}
