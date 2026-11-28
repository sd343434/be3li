import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { Prisma, type Auction, type User } from '@prisma/client';
import type { AuctionBid, AuctionDetail, AuctionInfo, AuctionUpdate, DeliverySpeed, PaymentMethod, ListingCard, Order } from '@be3li/shared';
import { ApiError } from '../common/api-error';
import { ENV, type Env } from '../config/env';
import { auctionInfo, cardInclude, ListingsService, PUBLIC_LISTING, toCard } from '../listings/listings.service';
import { NotificationsService } from '../notifications/notifications.service';
import { OrdersService } from '../orders/orders.service';
import { auctionBuyerFee } from '../orders/money';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { AuctionEntries, entryFee } from './auction-entries';
import { AuctionEvents } from './auction-events';
import { invalid, money } from './auction-terms';

type Tx = Prisma.TransactionClient;

/** A bid in the last two minutes pushes the end two minutes past that bid. */
const EXTENSION_MS = 2 * 60 * 1000;
/** The bidder an ended auction is offered to has one hour to pay the deposit. */
const PAYMENT_WINDOW_MS = 60 * 60 * 1000;
const SWEEP_EVERY_MS = 10 * 1000;

const notFound = () => new ApiError(404, 'not_found', 'Auction not found');

/** The least the next bid may be: the start price first, then highest + increment. */
const nextMinimum = (a: Auction) => (a.currentBid ? a.currentBid.add(a.minIncrement) : a.startPrice);

/** «سارة» → «س***»: bidders see that others are bidding, not who they are. */
const mask = (name: string | null) => `${(name ?? '').trim().charAt(0) || '•'}***`;

@Injectable()
export class AuctionsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Auctions');
  private sweeper?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly listings: ListingsService,
    private readonly orders: OrdersService,
    private readonly notifications: NotificationsService,
    private readonly events: AuctionEvents,
    private readonly entries: AuctionEntries,
    private readonly settings: SettingsService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Auctions start, end and move to the next bidder on the clock, not on a request. */
  onModuleInit() {
    if (this.env.nodeEnv === 'test') return;
    this.sweeper = setInterval(() => void this.tick().catch((e) => this.logger.error(`Auction sweep failed: ${e}`)), SWEEP_EVERY_MS);
    this.sweeper.unref();
  }

  onModuleDestroy() {
    if (this.sweeper) clearInterval(this.sweeper);
  }

  // ---------- reading ----------

  /** Auctions open for bidding or about to start, ending soonest first. */
  async list(q?: string): Promise<ListingCard[]> {
    await this.tick();
    const base = [PUBLIC_LISTING, { listingType: 'auction' as const }];
    const rows = await this.prisma.listing.findMany({
      where: { AND: [...base, ...(await this.listings.textFilter(q, base)).where] },
      include: cardInclude,
      orderBy: { auction: { endsAt: 'asc' } },
      take: 100,
    });
    return rows.map(toCard);
  }

  private async bidsOf(auctionId: string, viewer?: User | null): Promise<AuctionBid[]> {
    const bids = await this.prisma.bid.findMany({ where: { auctionId }, include: { user: true }, orderBy: [{ amount: 'desc' }], take: 20 });
    return bids.map((b) => ({ amount: b.amount.toFixed(3), bidder: mask(b.user.name), mine: b.userId === viewer?.id, createdAt: b.createdAt.toISOString() }));
  }

  private async highestBidderId(auctionId: string): Promise<string | null> {
    const top = await this.prisma.bid.findFirst({ where: { auctionId }, orderBy: { amount: 'desc' } });
    return top?.userId ?? null;
  }

  async get(id: string, viewer?: User | null): Promise<AuctionDetail> {
    await this.tick();
    const auction = await this.prisma.auction.findUnique({ where: { id } });
    if (!auction) throw notFound();
    // The listing page rules decide who may see it (public, or its seller / an admin).
    const listing = await this.listings.get(auction.listingId, viewer, true);
    const offered = !!viewer && auction.status === 'awaiting_payment' && auction.offeredToId === viewer.id;
    const settings = await this.settings.all();
    const order = offered ? await this.prisma.order.findFirst({ where: { auctionId: id, buyerId: viewer!.id, status: 'pending_deposit' } }) : null;
    return {
      listing,
      auction: auctionInfo(auction),
      bids: await this.bidsOf(id, viewer),
      nextMinimum: nextMinimum(auction).toFixed(3),
      entryFee: entryFee(auction, settings.auctionEntryPercent).toFixed(3),
      entryPercent: settings.auctionEntryPercent,
      buyerFee: auctionBuyerFee(offered ? auction.offeredAmount! : (auction.currentBid ?? auction.startPrice), settings).toFixed(3),
      mine: {
        entered: !!viewer && (await this.entries.entered(this.prisma, id, viewer.id)),
        highest: !!viewer && auction.bidCount > 0 && (await this.highestBidderId(id)) === viewer.id,
        offered,
        offeredAmount: offered ? auction.offeredAmount!.toFixed(3) : null,
        offerExpiresAt: offered ? auction.offerExpiresAt!.toISOString() : null,
        orderId: order?.id ?? null,
      },
    };
  }

  private async broadcast(auctionId: string): Promise<void> {
    const auction = await this.prisma.auction.findUnique({ where: { id: auctionId } });
    if (!auction) return;
    const last = await this.prisma.bid.findFirst({ where: { auctionId }, orderBy: { amount: 'desc' }, include: { user: true } });
    const update: AuctionUpdate = {
      type: 'auction',
      auction: auctionInfo(auction),
      nextMinimum: nextMinimum(auction).toFixed(3),
      lastBid: last ? { amount: last.amount.toFixed(3), bidder: mask(last.user.name), createdAt: last.createdAt.toISOString() } : null,
    };
    this.events.publish(auctionId, update);
  }

  /** The current state, for a viewer who just connected to the live socket. */
  async snapshot(auctionId: string): Promise<void> {
    await this.broadcast(auctionId);
  }

  // ---------- bidding ----------

  /** Locks the auction row so bids are handled strictly one after another. */
  private async lock(tx: Tx, id: string): Promise<Auction> {
    const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM auctions WHERE id = ${id}::uuid FOR UPDATE`;
    if (rows.length === 0) throw notFound();
    return tx.auction.findUniqueOrThrow({ where: { id } });
  }

  private async assertCanBid(tx: Tx, auction: Auction, user: User, now: Date) {
    if (user.role !== 'buyer' && user.role !== 'seller') throw new ApiError(403, 'forbidden', 'Only buyers can bid');
    if (auction.status !== 'live' || auction.startsAt > now || auction.endsAt <= now) {
      throw new ApiError(409, 'auction_not_live', 'This auction is not open for bidding');
    }
    const listing = await tx.listing.findFirst({ where: { AND: [PUBLIC_LISTING, { id: auction.listingId }] } });
    if (!listing) throw notFound();
    if (listing.sellerId === user.id) throw new ApiError(403, 'own_auction', 'You cannot bid on your own auction');
    if (!(await this.entries.entered(tx, auction.id, user.id))) throw new ApiError(402, 'auction_entry_required', 'Pay the entry fee to bid in this auction');
    return listing;
  }

  /** Pays the entry fee that opens bidding for this user. */
  async join(user: User, id: string, method?: PaymentMethod): Promise<AuctionDetail> {
    await this.tick();
    await this.entries.join(user, id, method);
    return this.get(id, user);
  }

  async bid(user: User, id: string, rawAmount: string, now = new Date()): Promise<AuctionDetail> {
    await this.tick(now);
    const amount = money(rawAmount, 'Bid');
    const outbid = await this.prisma.$transaction(async (tx) => {
      const auction = await this.lock(tx, id);
      await this.assertCanBid(tx, auction, user, now);
      const minimum = nextMinimum(auction);
      if (amount.lt(minimum)) throw new ApiError(409, 'bid_too_low', `The next bid must be at least ${minimum.toFixed(3)}`, { minimum: minimum.toFixed(3) });

      const previous = await tx.bid.findFirst({ where: { auctionId: id }, orderBy: { amount: 'desc' } });
      await tx.bid.create({ data: { auctionId: id, userId: user.id, amount, createdAt: now } });
      // A bid in the last two minutes keeps the auction open two more minutes, so nobody wins by timing alone.
      const extended = auction.endsAt.getTime() - now.getTime() <= EXTENSION_MS ? new Date(now.getTime() + EXTENSION_MS) : auction.endsAt;
      await tx.auction.update({ where: { id }, data: { currentBid: amount, bidCount: { increment: 1 }, endsAt: extended } });
      await tx.listing.update({ where: { id: auction.listingId }, data: { price: amount } });
      return previous && previous.userId !== user.id ? previous.userId : null;
    });
    if (outbid) await this.notifications.notify(outbid, 'auction_outbid', { auctionId: id, title: (await this.titleOf(id)) ?? undefined });
    await this.broadcast(id);
    return this.get(id, user);
  }

  /** Ends the auction at once at the buy-now price; the buyer then pays the deposit like any winner. */
  async buyNow(user: User, id: string, now = new Date()): Promise<AuctionDetail> {
    await this.tick(now);
    await this.prisma.$transaction(async (tx) => {
      const auction = await this.lock(tx, id);
      await this.assertCanBid(tx, auction, user, now);
      if (!auction.buyNowPrice) throw invalid('This auction has no buy-now price');
      // Once bidding has passed the buy-now price, it is no longer on offer.
      if (auction.currentBid && auction.currentBid.gte(auction.buyNowPrice)) throw invalid('Bidding has passed the buy-now price');
      await tx.bid.create({ data: { auctionId: id, userId: user.id, amount: auction.buyNowPrice, createdAt: now } });
      await tx.auction.update({ where: { id }, data: { currentBid: auction.buyNowPrice, bidCount: { increment: 1 }, endsAt: now } });
      await tx.listing.update({ where: { id: auction.listingId }, data: { price: auction.buyNowPrice } });
    });
    await this.tick(now);
    return this.get(id, user);
  }

  private async titleOf(auctionId: string): Promise<string | null> {
    const row = await this.prisma.auction.findUnique({ where: { id: auctionId }, include: { listing: { select: { title: true } } } });
    return row?.listing.title ?? null;
  }

  // ---------- the clock ----------

  /**
   * Everything that happens because time passed: scheduled auctions open,
   * finished ones are offered to their highest bidder, and an offer nobody paid
   * for within the hour moves to the next bidder.
   */
  async tick(now = new Date()): Promise<void> {
    await this.prisma.auction.updateMany({ where: { status: 'scheduled', startsAt: { lte: now } }, data: { status: 'live' } });

    const ended = await this.prisma.auction.findMany({ where: { status: 'live', endsAt: { lte: now } }, select: { id: true } });
    for (const { id } of ended) await this.offerNext(id, now, 'live');

    const lapsed = await this.prisma.auction.findMany({ where: { status: 'awaiting_payment', offerExpiresAt: { lte: now } }, select: { id: true } });
    for (const { id } of lapsed) await this.offerNext(id, now, 'awaiting_payment');
  }

  /** Offers the auction to the highest bidder who has not already let an offer lapse. */
  private async offerNext(id: string, now: Date, from: 'live' | 'awaiting_payment'): Promise<void> {
    const result = await this.prisma.$transaction(async (tx) => {
      const auction = await this.lock(tx, id);
      if (auction.status !== from) return null;
      if (from === 'live' && auction.endsAt > now) return null; // a late bid extended it meanwhile
      if (from === 'awaiting_payment' && auction.offerExpiresAt! > now) return null;

      const passedOver = from === 'awaiting_payment' && auction.offeredToId ? [...auction.passedOver, auction.offeredToId] : auction.passedOver;
      // Whoever was offered it and did not pay loses the order that was waiting for their deposit.
      if (from === 'awaiting_payment') {
        // They won and did not pay within the hour: the entry fee is lost.
        if (auction.offeredToId && (await this.entries.forfeit(tx, id, auction.offeredToId))) {
          await this.notifications.notify(auction.offeredToId, 'auction_entry_forfeited', { auctionId: id, title: (await tx.listing.findUniqueOrThrow({ where: { id: auction.listingId } })).title }, tx);
        }
        await tx.order.updateMany({ where: { auctionId: id, status: 'pending_deposit' }, data: { status: 'cancelled', cancelledBy: 'system' } });
      }
      // Each bidder's best bid, highest first, skipping those already passed over.
      const next = await tx.bid.findFirst({ where: { auctionId: id, userId: { notIn: passedOver } }, orderBy: { amount: 'desc' } });
      const listing = await tx.listing.findUniqueOrThrow({ where: { id: auction.listingId } });

      if (!next) {
        await tx.auction.update({ where: { id }, data: { status: 'unsold', passedOver, offeredToId: null, offeredAmount: null, offerExpiresAt: null } });
        await this.entries.refundAll(tx, id);
        await this.notifications.notify(listing.sellerId, 'auction_unsold', { auctionId: id, title: listing.title }, tx);
        return { won: null };
      }
      await tx.auction.update({
        where: { id },
        data: { status: 'awaiting_payment', passedOver, offeredToId: next.userId, offeredAmount: next.amount, offerExpiresAt: new Date(now.getTime() + PAYMENT_WINDOW_MS) },
      });
      await tx.listing.update({ where: { id: auction.listingId }, data: { price: next.amount } });
      await this.notifications.notify(next.userId, 'auction_won', { auctionId: id, title: listing.title }, tx);
      return { won: next.userId };
    });
    if (result) await this.broadcast(id);
  }

  // ---------- paying ----------

  /**
   * The bidder the auction is offered to chooses an address; this creates the
   * order at the winning amount. Its deposit is due when the offer expires.
   */
  async checkout(user: User, id: string, addressId: string, speed: DeliverySpeed = 'next_day'): Promise<Order> {
    await this.tick();
    const auction = await this.prisma.auction.findUnique({ where: { id } });
    if (!auction) throw notFound();
    if (auction.status !== 'awaiting_payment' || auction.offeredToId !== user.id) {
      throw new ApiError(409, 'auction_not_live', 'This auction is not waiting for your payment');
    }
    // Starting again (say, with another address) replaces the order that was waiting.
    await this.prisma.order.updateMany({ where: { auctionId: id, buyerId: user.id, status: 'pending_deposit' }, data: { status: 'cancelled', cancelledBy: 'buyer' } });
    return this.orders.placeForAuction(user, { auctionId: id, listingId: auction.listingId, price: auction.offeredAmount!, addressId, speed, depositDueAt: auction.offerExpiresAt! });
  }

  // ---------- cancelling ----------

  /** The admin team can stop an auction at any point; bidders owe nothing. */
  async cancel(id: string, reason: string): Promise<void> {
    const auction = await this.prisma.auction.findUnique({ where: { id } });
    if (!auction) throw notFound();
    if (['sold', 'cancelled', 'unsold'].includes(auction.status)) throw new ApiError(409, 'auction_not_live', 'This auction is already over');
    // Hiding the listing is what cancels its auction and tells the seller why.
    await this.listings.setHidden(auction.listingId, true, reason);
    await this.broadcast(id);
  }
}
