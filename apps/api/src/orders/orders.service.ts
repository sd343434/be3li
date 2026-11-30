import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { Prisma, type Order as DbOrder, type OrderEvent, type OrderItem, type OrderStatus, type User } from '@prisma/client';
import type { AddressInput, CartLine, CheckoutQuote, DeliverySpeed, Order, OrderItemInput, OrderLine, PaymentMethod } from '@be3li/shared';
import { randomInt } from 'node:crypto';
import { AuctionEntries } from '../auctions/auction-entries';
import { ApiError } from '../common/api-error';
import { DispatchService } from '../deliveries/dispatch.service';
import { normalizePhone } from '../common/phone';
import { ENV, type Env } from '../config/env';
import { toCard, cardInclude, PUBLIC_LISTING, SELLABLE_LISTING } from '../listings/listings.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PAYMENT_PROVIDER, type PaymentProvider } from '../payments/payment.provider';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { WalletService } from '../wallet/wallet.service';
import { auctionBuyerFee, auctionSellerPercent, deliveryFee, distanceKm, money, orderAmounts, percentOf, type Amounts } from './money';

type Tx = Prisma.TransactionClient;
type FullOrder = DbOrder & {
  events: OrderEvent[];
  buyer: User;
  seller: User;
  reviews: { authorId: string }[];
  shipment: { stage: string | null; warehouseAt: Date | null } | null;
  items: (OrderItem & { listing: { media: { uploadId: string }[] } })[];
};

const orderInclude = {
  events: { orderBy: { createdAt: 'asc' as const } },
  buyer: true,
  seller: true,
  reviews: { select: { authorId: true } },
  shipment: { select: { stage: true, warehouseAt: true } },
  items: { include: { listing: { select: { media: { orderBy: { order: 'asc' as const }, take: 1, select: { uploadId: true } } } } } },
};

/** A new order waits this long for its deposit, then cancels itself. */
const DEPOSIT_WINDOW_MS = 30 * 60 * 1000;
const SWEEP_EVERY_MS = 60 * 1000;

const lineDto = (i: PricedItem): OrderLine => ({
  listingId: i.listingId,
  title: i.title,
  quantity: i.quantity,
  unitPrice: i.unitPrice.toFixed(3),
  lineTotal: i.lineTotal.toFixed(3),
  coverImageId: i.coverImageId,
});

const PAGE_SIZE = 25;
const invalid = (message: string) => new ApiError(400, 'order_invalid', message);
const wrongState = (message = 'The order is not in a state that allows this') => new ApiError(409, 'order_state_invalid', message);
const notFound = () => new ApiError(404, 'not_found', 'Order not found');

interface PricedItem {
  listingId: string;
  title: string;
  quantity: number;
  unitPrice: Prisma.Decimal;
  lineTotal: Prisma.Decimal;
  coverImageId: string | null;
}

/** One order to be: everything bought from one seller with one way of handing it over. */
interface PricedOrder {
  sellerId: string;
  sellerName: string;
  delivery: boolean;
  distanceKm: number | null;
  /** What this order actually gets; a same-day request falls back to next-day when it is not available. */
  speed: DeliverySpeed;
  sameDayAvailable: boolean;
  pickup: { lat: number; lng: number; address: string } | null;
  items: PricedItem[];
  amounts: Amounts;
  depositPercent: number;
  commissionPercent: number;
}

@Injectable()
export class OrdersService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Orders');
  private sweeper?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
    @Inject(PAYMENT_PROVIDER) private readonly payments: PaymentProvider,
    @Inject(ENV) private readonly env: Env,
    private readonly dispatch: DispatchService,
    private readonly wallet: WalletService,
    private readonly auctionEntries: AuctionEntries,
  ) {}

  /** Unpaid orders are cancelled in the background once their deposit window closes. */
  onModuleInit() {
    if (this.env.nodeEnv === 'test') return;
    this.sweeper = setInterval(() => void this.expireUnpaid().catch((e) => this.logger.error(`Expiry sweep failed: ${e}`)), SWEEP_EVERY_MS);
    this.sweeper.unref();
  }

  onModuleDestroy() {
    if (this.sweeper) clearInterval(this.sweeper);
  }

  // ---------- addresses ----------

  listAddresses(user: User) {
    return this.prisma.address.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' } });
  }

  async createAddress(user: User, input: AddressInput) {
    await this.settings.assertRegion(input.governorate);
    const phone = normalizePhone(input.phone, await this.settings.phoneRegion());
    if (!phone) throw new ApiError(400, 'phone_invalid', 'Invalid phone number');
    return this.prisma.address.create({ data: { ...input, phone, userId: user.id } });
  }

  async removeAddress(user: User, id: string): Promise<void> {
    await this.prisma.address.deleteMany({ where: { id, userId: user.id } });
  }

  // ---------- cart ----------

  async cart(user: User): Promise<CartLine[]> {
    const rows = await this.prisma.cartItem.findMany({
      where: { userId: user.id },
      include: { listing: { include: cardInclude } },
      orderBy: { createdAt: 'asc' },
    });
    const purchasable = new Set(
      (
        await this.prisma.listing.findMany({
          where: { AND: [PUBLIC_LISTING, { id: { in: rows.map((r) => r.listingId) } }] },
          select: { id: true },
        })
      ).map((l) => l.id),
    );
    return rows.map((r) => ({
      listing: toCard(r.listing),
      quantity: r.quantity,
      available: purchasable.has(r.listingId) && r.listing.quantity >= r.quantity && !r.listing.category.isRealEstate,
    }));
  }

  async setCartItem(user: User, listingId: string, quantity: number): Promise<void> {
    await this.purchasable(user, listingId, quantity);
    await this.prisma.cartItem.upsert({
      where: { userId_listingId: { userId: user.id, listingId } },
      create: { userId: user.id, listingId, quantity },
      update: { quantity },
    });
  }

  async removeCartItem(user: User, listingId: string): Promise<void> {
    await this.prisma.cartItem.deleteMany({ where: { userId: user.id, listingId } });
  }

  // ---------- pricing ----------

  /** A listing this user may buy in this quantity, or an error saying why not. */
  private async purchasable(user: User, listingId: string, quantity: number, auctionPrice?: Prisma.Decimal) {
    if (user.role !== 'buyer' && user.role !== 'seller') throw new ApiError(403, 'forbidden', 'Only buyers can order');
    const listing = await this.prisma.listing.findFirst({
      // An auction's winner buys it after it ended, when it is no longer in the market.
      where: { AND: [auctionPrice ? SELLABLE_LISTING : PUBLIC_LISTING, { id: listingId }] },
      include: { category: true },
    });
    if (!listing) throw new ApiError(404, 'not_found', 'Listing not found');
    // An auction is won by bidding, never bought from the cart.
    if (listing.listingType === 'auction' && !auctionPrice) throw invalid('Auction listings are bought by bidding');
    if (listing.sellerId === user.id) throw new ApiError(403, 'own_listing', 'You cannot buy your own listing');
    // Real estate is contact-only: no online purchase and no delivery.
    if (listing.category.isRealEstate) throw invalid('Real-estate listings cannot be bought online');
    if (listing.quantity < quantity) throw new ApiError(409, 'out_of_stock', 'Not enough stock');
    return listing;
  }

  /**
   * Prices a basket and splits it into orders: items from the same seller that
   * are delivered by be3li travel together and pay one delivery fee.
   */
  private async price(user: User, items: OrderItemInput[], address: { lat: number; lng: number; governorate: string | null }, requested: DeliverySpeed, auctionPrice?: Prisma.Decimal): Promise<PricedOrder[]> {
    if (new Set(items.map((i) => i.listingId)).size !== items.length) throw invalid('The same listing appears twice');
    const settings = await this.settings.all();

    const groups = new Map<string, { sellerId: string; delivery: boolean; items: PricedItem[] }>();
    for (const item of items) {
      const listing = await this.purchasable(user, item.listingId, item.quantity, auctionPrice);
      const unitPrice = auctionPrice ?? listing.price;
      const key = `${listing.sellerId}:${listing.deliveryEnabled}`;
      const group = groups.get(key) ?? { sellerId: listing.sellerId, delivery: listing.deliveryEnabled, items: [] };
      const cover = await this.prisma.listingMedia.findFirst({ where: { listingId: listing.id }, orderBy: { order: 'asc' } });
      group.items.push({
        listingId: listing.id,
        title: listing.title,
        quantity: item.quantity,
        unitPrice,
        lineTotal: money(unitPrice.mul(item.quantity)),
        coverImageId: cover?.uploadId ?? null,
      });
      groups.set(key, group);
    }

    const orders: PricedOrder[] = [];
    for (const group of groups.values()) {
      const seller = await this.prisma.user.findUniqueOrThrow({ where: { id: group.sellerId } });
      const application = await this.prisma.sellerApplication.findFirst({
        where: { userId: group.sellerId, status: 'approved' },
        orderBy: { createdAt: 'desc' },
      });
      const pickup = application ? { lat: application.pickupLat, lng: application.pickupLng, address: application.pickupAddress } : null;
      let km: number | null = null;
      let fee = new Prisma.Decimal(0);
      let sameDayAvailable = false;
      let speed: DeliverySpeed = 'next_day';
      if (group.delivery) {
        // Delivery is priced from the seller's pickup point to the buyer's address.
        if (!pickup) throw invalid('This seller has no pickup location yet');
        km = Math.round(distanceKm(pickup, address) * 10) / 10;
        // Either one fixed price, or a base plus a rate per kilometre.
        fee =
          settings.deliveryFeeMode === 'fixed'
            ? money(new Prisma.Decimal(settings.deliveryFixedFee))
            : deliveryFee(km, settings.deliveryBaseFee, settings.deliveryFeePerKm);
        // Same-day runs only inside one governorate, and only while the admin team offers it.
        sameDayAvailable = settings.sameDayEnabled && !!application?.governorate && application.governorate === address.governorate;
        if (requested === 'same_day' && sameDayAvailable) {
          speed = 'same_day';
          // It costs a little more than next-day.
          fee = money(fee.add(settings.sameDayExtraFee));
        }
      }
      // A seller's own commission rate, when the admin team set one, replaces the general rate.
      // An auction sale has its own rates, by the winning price.
      const commissionPercent = auctionPrice ? auctionSellerPercent(auctionPrice, settings) : (seller.commissionPercent?.toNumber() ?? settings.commissionPercent);
      orders.push({
        sellerId: group.sellerId,
        sellerName: seller.businessName ?? seller.name ?? '',
        delivery: group.delivery,
        distanceKm: km,
        speed,
        sameDayAvailable,
        pickup,
        items: group.items,
        depositPercent: settings.depositPercent,
        commissionPercent,
        amounts: orderAmounts({
          itemsTotal: group.items.reduce((sum, i) => sum.add(i.lineTotal), new Prisma.Decimal(0)),
          deliveryFee: fee,
          depositPercent: settings.depositPercent,
          commissionPercent,
          buyerFee: auctionPrice ? auctionBuyerFee(auctionPrice, settings) : undefined,
        }),
      });
    }
    return orders;
  }

  private async address(user: User, addressId: string) {
    const address = await this.prisma.address.findFirst({ where: { id: addressId, userId: user.id } });
    if (!address) throw new ApiError(400, 'address_invalid', 'Choose a delivery address');
    return address;
  }

  async quote(user: User, items: OrderItemInput[], addressId: string, speed: DeliverySpeed = 'next_day'): Promise<CheckoutQuote> {
    const orders = await this.price(user, items, await this.address(user, addressId), speed);
    const sum = (pick: (a: Amounts) => Prisma.Decimal) => orders.reduce((total, o) => total.add(pick(o.amounts)), new Prisma.Decimal(0)).toFixed(3);
    return {
      orders: orders.map((o) => ({
        sellerName: o.sellerName,
        items: o.items.map(lineDto),
        delivery: o.delivery,
        distanceKm: o.distanceKm,
        deliverySpeed: o.speed,
        sameDayAvailable: o.sameDayAvailable,
        depositPercent: o.depositPercent,
        itemsTotal: o.amounts.itemsTotal.toFixed(3),
        deliveryFee: o.amounts.deliveryFee.toFixed(3),
        buyerFee: o.amounts.buyerFee.toFixed(3),
        depositAmount: o.amounts.depositAmount.toFixed(3),
        remainingAmount: o.amounts.remainingAmount.toFixed(3),
      })),
      depositTotal: sum((a) => a.depositAmount),
      remainingTotal: sum((a) => a.remainingAmount),
    };
  }

  // ---------- placing and paying ----------

  /**
   * One order per seller. Each waits up to 30 minutes for its deposit; until
   * then nothing is reserved and the seller sees nothing.
   */
  async place(
    user: User,
    items: OrderItemInput[],
    addressId: string,
    speed: DeliverySpeed = 'next_day',
    auction?: { id: string; price: Prisma.Decimal; depositDueAt: Date },
  ): Promise<Order[]> {
    const address = await this.address(user, addressId);
    const priced = await this.price(user, items, address, speed, auction?.price);
    const snapshot: AddressInput = { label: address.label, governorate: address.governorate ?? '', city: address.city, details: address.details, phone: address.phone, lat: address.lat, lng: address.lng };
    // An auction's winner has until their offer expires; everyone else has 30 minutes.
    const depositDueAt = auction?.depositDueAt ?? new Date(Date.now() + DEPOSIT_WINDOW_MS);

    const ids = await this.prisma.$transaction(async (tx) => {
      const created: string[] = [];
      for (const o of priced) {
        const order = await tx.order.create({
          data: {
            buyerId: user.id,
            sellerId: o.sellerId,
            delivery: o.delivery,
            distanceKm: o.distanceKm,
            depositPercent: o.depositPercent,
            commissionPercent: o.commissionPercent,
            ...o.amounts,
            deliverySpeed: o.speed,
            depositDueAt,
            auctionId: auction?.id,
            address: snapshot as unknown as Prisma.InputJsonValue,
            pickup: (o.pickup ?? {}) as Prisma.InputJsonValue,
            items: { create: o.items.map(({ coverImageId: _cover, ...item }) => item) },
            events: { create: { status: 'pending_deposit', actorId: user.id } },
          },
        });
        created.push(order.id);
      }
      await tx.cartItem.deleteMany({ where: { userId: user.id, listingId: { in: items.map((i) => i.listingId) } } });
      return created;
    });
    return Promise.all(ids.map((id) => this.load(id).then((o) => this.toDto(o, user))));
  }

  /** The order for an auction's winner, at the winning amount. */
  async placeForAuction(user: User, a: { auctionId: string; listingId: string; price: Prisma.Decimal; addressId: string; speed: DeliverySpeed; depositDueAt: Date }): Promise<Order> {
    const [order] = await this.place(user, [{ listingId: a.listingId, quantity: 1 }], a.addressId, a.speed, { id: a.auctionId, price: a.price, depositDueAt: a.depositDueAt });
    return order;
  }

  /**
   * Cancels orders whose deposit window has closed. Nothing was paid or
   * reserved for them, so there is nothing to give back.
   */
  async expireUnpaid(now = new Date()): Promise<number> {
    const overdue = await this.prisma.order.findMany({ where: { status: 'pending_deposit', depositDueAt: { lte: now } }, take: 200 });
    let expired = 0;
    for (const order of overdue) {
      await this.prisma.$transaction(async (tx) => {
        const moved = await tx.order.updateMany({ where: { id: order.id, status: 'pending_deposit' }, data: { status: 'cancelled', cancelledBy: 'system' } });
        if (moved.count === 0) return; // paid or cancelled in the meantime
        await tx.orderEvent.create({ data: { orderId: order.id, status: 'cancelled' } });
        await this.notifications.notify(order.buyerId, 'order_update', { number: order.number, status: 'cancelled', orderId: order.id }, tx);
        expired++;
      });
    }
    return expired;
  }

  /** Takes every item of an order out of stock, all or nothing. */
  private reserve(order: DbOrder & { items: OrderItem[] }) {
    return this.prisma.$transaction(async (tx) => {
      for (const item of order.items) {
        // The listing must still be on sale, and the stock is taken atomically.
        const taken = await tx.listing.updateMany({
          where: { AND: [order.auctionId ? SELLABLE_LISTING : PUBLIC_LISTING, { id: item.listingId, quantity: { gte: item.quantity } }] },
          data: { quantity: { decrement: item.quantity } },
        });
        if (taken.count === 0) throw new ApiError(409, 'out_of_stock', `"${item.title}" is no longer available`);
      }
    });
  }

  /** Paying the deposit is what closes an auction: it is sold to this buyer. */
  private async auctionSold(tx: Tx, order: DbOrder): Promise<void> {
    if (!order.auctionId) return;
    const sold = await tx.auction.updateMany({
      where: { id: order.auctionId, status: 'awaiting_payment', offeredToId: order.buyerId },
      data: { status: 'sold', winnerId: order.buyerId },
    });
    if (sold.count === 0) throw wrongState('This auction is no longer waiting for your payment');
    // Sold: everyone who did not win gets their entry fee back.
    await this.auctionEntries.sold(tx, order.auctionId, order.buyerId);
  }

  private async restock(tx: Tx, orderId: string): Promise<void> {
    for (const item of await tx.orderItem.findMany({ where: { orderId } })) {
      await tx.listing.update({ where: { id: item.listingId }, data: { quantity: { increment: item.quantity } } });
    }
  }

  /**
   * Pays the deposit: reserves the stock, charges the buyer, then confirms the
   * order. If the charge fails the stock goes back; if confirming fails after a
   * successful charge, the charge is refunded.
   */
  async payDeposit(user: User, id: string, requested?: PaymentMethod): Promise<Order> {
    const method = await this.settings.paymentMethod(requested);
    const order = await this.prisma.order.findFirst({ where: { id, buyerId: user.id }, include: { items: true } });
    if (!order) throw notFound();
    if (order.status === 'pending_deposit' && order.depositDueAt <= new Date()) {
      await this.expireUnpaid();
      throw wrongState('The time to pay the deposit has passed; the order was cancelled');
    }
    if (order.status !== 'pending_deposit') throw wrongState('The deposit was already paid or the order was cancelled');
    const { currency } = await this.settings.all();

    await this.reserve(order);
    const release = () => this.prisma.$transaction((tx) => this.restock(tx, id));

    if (method === 'wallet') {
      // From the balance: the debit and the confirmation succeed or fail together.
      try {
        await this.prisma.$transaction(async (tx) => {
          const moved = await tx.order.updateMany({ where: { id, status: 'pending_deposit' }, data: { status: 'deposit_paid', fundsStatus: 'held' } });
          if (moved.count === 0) throw wrongState();
          await this.wallet.move(tx, user.id, order.depositAmount.neg(), 'payment', { orderId: id });
          await tx.payment.create({ data: { orderId: id, kind: 'deposit', amount: order.depositAmount, currency, provider: 'wallet', status: 'succeeded' } });
          await this.auctionSold(tx, order);
          await this.record(tx, order, 'deposit_paid', user.id);
        });
      } catch (e) {
        await release();
        throw e;
      }
      return this.toDto(await this.load(id), user);
    }

    let charge;
    try {
      charge = await this.payments.charge({ amount: order.depositAmount.toFixed(3), currency, reference: `order-${order.number}-deposit` });
    } catch (e) {
      await release();
      throw e;
    }
    if (!charge.ok) {
      await release();
      await this.prisma.payment.create({ data: { orderId: id, kind: 'deposit', amount: order.depositAmount, currency, provider: this.payments.name, status: 'failed' } });
      throw new ApiError(402, 'payment_failed', charge.reason);
    }

    try {
      await this.prisma.$transaction(async (tx) => {
        const moved = await tx.order.updateMany({ where: { id, status: 'pending_deposit' }, data: { status: 'deposit_paid', fundsStatus: 'held' } });
        if (moved.count === 0) throw wrongState();
        await tx.payment.create({ data: { orderId: id, kind: 'deposit', amount: order.depositAmount, currency, provider: this.payments.name, providerRef: charge.ref, status: 'succeeded' } });
        await this.auctionSold(tx, order);
        await this.record(tx, order, 'deposit_paid', user.id);
      });
    } catch (e) {
      // Paid twice at the same moment, or the database failed: undo this attempt.
      await release();
      await this.payments.refund({ chargeRef: charge.ref, amount: order.depositAmount.toFixed(3), currency }).catch((err) => this.logger.error(`Refund failed for order ${order.number}: ${err}`));
      throw e;
    }
    return this.toDto(await this.load(id), user);
  }

  /** Pays the remaining amount online, any time before delivery. Otherwise it is collected on delivery. */
  async payRemaining(user: User, id: string, requested?: PaymentMethod): Promise<Order> {
    const method = await this.settings.paymentMethod(requested);
    const order = await this.prisma.order.findFirst({ where: { id, buyerId: user.id } });
    if (!order) throw notFound();
    const payable: OrderStatus[] = ['deposit_paid', 'seller_confirmed', 'picked_up', 'out_for_delivery'];
    if (!payable.includes(order.status) || order.remainingPaidVia) throw wrongState('The remaining amount cannot be paid now');
    const { currency } = await this.settings.all();

    // Claim first so two taps cannot charge twice.
    const claimed = await this.prisma.order.updateMany({ where: { id, remainingPaidVia: null, status: { in: payable } }, data: { remainingPaidVia: 'online' } });
    if (claimed.count === 0) throw wrongState('The remaining amount cannot be paid now');
    const unclaim = () => this.prisma.order.update({ where: { id }, data: { remainingPaidVia: null } });

    if (method === 'wallet') {
      try {
        await this.prisma.$transaction(async (tx) => {
          await this.wallet.move(tx, user.id, order.remainingAmount.neg(), 'payment', { orderId: id });
          await tx.payment.create({ data: { orderId: id, kind: 'remaining', amount: order.remainingAmount, currency, provider: 'wallet', status: 'succeeded' } });
        });
      } catch (e) {
        await unclaim();
        throw e;
      }
      return this.toDto(await this.load(id), user);
    }

    let charge;
    try {
      charge = await this.payments.charge({ amount: order.remainingAmount.toFixed(3), currency, reference: `order-${order.number}-remaining` });
    } catch (e) {
      await unclaim();
      throw e;
    }
    if (!charge.ok) {
      await unclaim();
      throw new ApiError(402, 'payment_failed', charge.reason);
    }
    await this.prisma.payment.create({ data: { orderId: id, kind: 'remaining', amount: order.remainingAmount, currency, provider: this.payments.name, providerRef: charge.ref, status: 'succeeded' } });
    return this.toDto(await this.load(id), user);
  }

  // ---------- status changes ----------

  /** Moves an order between statuses, only from one of the expected ones. */
  private async move(
    tx: Tx,
    order: DbOrder,
    from: OrderStatus[],
    to: OrderStatus,
    actorId: string,
    extra: Prisma.OrderUpdateManyMutationInput = {},
    note?: string,
  ): Promise<void> {
    const moved = await tx.order.updateMany({ where: { id: order.id, status: { in: from } }, data: { status: to, ...extra } });
    if (moved.count === 0) throw wrongState();
    if (to === 'completed' || to === 'cancelled' || to === 'returned') await this.auctionEntries.orderEnded(tx, order, to, actorId);
    await this.record(tx, order, to, actorId, note);
  }

  /** Writes the timeline entry and tells both sides. */
  private async record(tx: Tx, order: DbOrder, status: OrderStatus, actorId: string, note?: string): Promise<void> {
    await tx.orderEvent.create({ data: { orderId: order.id, status, actorId, note } });
    const data = { number: order.number, status, orderId: order.id };
    await this.notifications.notify(order.buyerId, 'order_update', data, tx);
    await this.notifications.notify(order.sellerId, 'order_update', data, tx);
  }

  /** Marks delivery: whatever was not paid online is collected in cash. */
  private async deliver(tx: Tx, order: DbOrder, actorId: string): Promise<void> {
    const { currency } = await this.settings.all();
    const cash = !order.remainingPaidVia;
    await this.move(tx, order, [order.delivery ? 'out_for_delivery' : 'seller_confirmed'], 'delivered', actorId, cash ? { remainingPaidVia: 'cod' } : {});
    if (cash) {
      await tx.payment.create({ data: { orderId: order.id, kind: 'remaining', amount: order.remainingAmount, currency, provider: 'cod', status: 'succeeded' } });
    }
  }

  /** Gives the buyer back everything paid online and puts the stock back. */
  private async refundAndRestock(tx: Tx, order: DbOrder): Promise<void> {
    const { currency } = await this.settings.all();
    const paid = await tx.payment.findMany({ where: { orderId: order.id, status: 'succeeded', kind: { in: ['deposit', 'remaining'] }, provider: { not: 'cod' } } });
    for (const payment of paid) {
      // Paid from the wallet: the money goes back to the wallet.
      if (payment.provider === 'wallet') {
        await this.wallet.move(tx, order.buyerId, payment.amount, 'refund', { orderId: order.id });
        await tx.payment.create({ data: { orderId: order.id, kind: 'refund', amount: payment.amount, currency, provider: 'wallet', status: 'succeeded' } });
        continue;
      }
      if (!payment.providerRef) continue;
      const refund = await this.payments.refund({ chargeRef: payment.providerRef, amount: payment.amount.toFixed(3), currency });
      await tx.payment.create({ data: { orderId: order.id, kind: 'refund', amount: payment.amount, currency, provider: this.payments.name, providerRef: refund.ref, status: 'succeeded' } });
    }
    // Stock was only taken once the deposit was paid.
    if (order.status !== 'pending_deposit') await this.restock(tx, order.id);
    // An order that is called off no longer needs a courier.
    await tx.delivery.updateMany({ where: { orderId: order.id, status: { not: 'delivered' } }, data: { status: 'cancelled' } });
  }

  private async findFor(user: User, id: string): Promise<DbOrder> {
    const order = await this.prisma.order.findUnique({ where: { id } });
    const involved = order && (order.buyerId === user.id || order.sellerId === user.id || user.role === 'admin');
    // Until the deposit is paid, the order does not exist for the seller.
    if (!order || !involved || (order.sellerId === user.id && user.role !== 'admin' && order.status === 'pending_deposit' && order.buyerId !== user.id)) throw notFound();
    return order;
  }

  /**
   * Buyer: may cancel before the seller confirms. Seller: may cancel until the
   * goods are collected. Either way the buyer gets back what they paid.
   */
  async cancel(user: User, id: string, reason: string): Promise<Order> {
    const order = await this.findFor(user, id);
    const isBuyer = order.buyerId === user.id;
    const allowed: OrderStatus[] = isBuyer ? ['pending_deposit', 'deposit_paid'] : ['deposit_paid', 'seller_confirmed'];
    if (!isBuyer && order.sellerId !== user.id) throw new ApiError(403, 'forbidden', 'Not your order');
    await this.prisma.$transaction(async (tx) => {
      await this.move(tx, order, allowed, 'cancelled', user.id, { cancelReason: reason, cancelledBy: isBuyer ? 'buyer' : 'seller', fundsStatus: order.fundsStatus === 'held' ? 'refunded' : 'none' }, reason);
      await this.refundAndRestock(tx, order);
    });
    return this.toDto(await this.load(id), user);
  }

  async sellerConfirm(user: User, id: string): Promise<Order> {
    const order = await this.findFor(user, id);
    if (order.sellerId !== user.id) throw new ApiError(403, 'forbidden', 'Only the seller can confirm');
    const { courierSharePercent, sameDayPlatformFee } = await this.settings.all();
    const sameDay = order.deliverySpeed === 'same_day';
    // Same-day: the platform keeps a fixed amount and the courier gets the rest.
    // Next-day: the courier gets a share of the fee.
    const courierEarning = sameDay
      ? money(Prisma.Decimal.max(0, order.deliveryFee.sub(sameDayPlatformFee)))
      : percentOf(order.deliveryFee, courierSharePercent);
    const deliveryId = await this.prisma.$transaction(async (tx) => {
      await this.move(tx, order, ['deposit_paid'], 'seller_confirmed', user.id);
      if (!order.delivery) return null;
      // The goods are ready: open a delivery task for a courier.
      const delivery = await tx.delivery.create({
        data: {
          orderId: order.id,
          fee: order.deliveryFee,
          courierEarning,
          // Same-day tasks go out to every available courier; the first to accept takes it.
          broadcast: sameDay,
          confirmCode: String(randomInt(0, 10000)).padStart(4, '0'),
        },
      });
      return delivery.id;
    });
    if (deliveryId) await this.dispatch.dispatch(deliveryId).catch((e) => this.logger.error(`Dispatch failed for order ${order.number}: ${e}`));
    return this.toDto(await this.load(id), user);
  }

  /**
   * A delivery step taken by the courier (or by the admin team on their behalf):
   * moves the order and returns the cash collected at the door, if any.
   */
  async deliveryStep(tx: Tx, orderId: string, to: 'picked_up' | 'out_for_delivery' | 'delivered', actorId: string): Promise<Prisma.Decimal> {
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
    if (to === 'picked_up') await this.move(tx, order, ['seller_confirmed'], 'picked_up', actorId);
    else if (to === 'out_for_delivery') await this.move(tx, order, ['picked_up'], 'out_for_delivery', actorId);
    else {
      await this.deliver(tx, order, actorId);
      if (!order.remainingPaidVia) return order.remainingAmount;
    }
    return new Prisma.Decimal(0);
  }

  /** For orders without be3li delivery: the seller hands the goods to the buyer directly. */
  async handOver(user: User, id: string): Promise<Order> {
    const order = await this.findFor(user, id);
    if (order.sellerId !== user.id) throw new ApiError(403, 'forbidden', 'Only the seller can do this');
    if (order.delivery) throw wrongState('This order is delivered by be3li');
    await this.prisma.$transaction((tx) => this.deliver(tx, order, user.id));
    return this.toDto(await this.load(id), user);
  }

  /** «استلمت الطلب كما كان موضّح بالإعلان»: only now does the money go to the seller. */
  async confirmReceived(user: User, id: string): Promise<Order> {
    const order = await this.findFor(user, id);
    if (order.buyerId !== user.id) throw new ApiError(403, 'forbidden', 'Only the buyer can confirm receipt');
    await this.prisma.$transaction((tx) => this.move(tx, order, ['delivered'], 'completed', user.id, { fundsStatus: 'released' }));
    return this.toDto(await this.load(id), user);
  }

  /** The buyer says the delivery is not as described; the money stays held for the admin team to decide. */
  async reportIssue(user: User, id: string, reason: string): Promise<Order> {
    const order = await this.findFor(user, id);
    if (order.buyerId !== user.id) throw new ApiError(403, 'forbidden', 'Only the buyer can report an issue');
    const flagged = await this.prisma.order.updateMany({ where: { id, status: 'delivered', issueReason: null }, data: { issueReason: reason } });
    if (flagged.count === 0) throw wrongState();
    await this.prisma.orderEvent.create({ data: { orderId: id, status: 'delivered', actorId: user.id, note: reason } });
    return this.toDto(await this.load(id), user);
  }

  // ---------- admin ----------

  /** Delivery steps, one at a time, until the courier app takes them over. */
  async advance(admin: User, id: string, to: 'picked_up' | 'out_for_delivery' | 'delivered'): Promise<Order> {
    const order = await this.prisma.order.findUnique({ where: { id } });
    if (!order) throw notFound();
    if (!order.delivery) throw wrongState('This order is not delivered by be3li');
    await this.prisma.$transaction(async (tx) => {
      const cash = await this.deliveryStep(tx, id, to, admin.id);
      // Keep the courier's task in step with what the admin team recorded.
      await tx.delivery.updateMany({
        where: { orderId: id, status: { notIn: ['delivered', 'cancelled'] } },
        data: to === 'delivered' ? { status: 'delivered', deliveredAt: new Date(), cashCollected: cash } : { status: to },
      });
    });
    return this.toDto(await this.load(id), admin);
  }

  /** The admin team closes an order: complete it, return it, or cancel it. */
  async resolve(admin: User, id: string, outcome: 'completed' | 'returned' | 'cancelled', reason: string): Promise<Order> {
    const order = await this.prisma.order.findUnique({ where: { id } });
    if (!order) throw notFound();
    await this.prisma.$transaction(async (tx) => {
      if (outcome === 'completed') {
        await this.move(tx, order, ['delivered'], 'completed', admin.id, { fundsStatus: 'released' }, reason);
      } else if (outcome === 'returned') {
        await this.move(tx, order, ['delivered'], 'returned', admin.id, { fundsStatus: 'refunded', cancelReason: reason, cancelledBy: 'admin' }, reason);
        await this.refundAndRestock(tx, order);
      } else {
        await this.move(tx, order, ['pending_deposit', 'deposit_paid', 'seller_confirmed', 'picked_up', 'out_for_delivery'], 'cancelled', admin.id, { fundsStatus: order.fundsStatus === 'held' ? 'refunded' : 'none', cancelReason: reason, cancelledBy: 'admin' }, reason);
        await this.refundAndRestock(tx, order);
      }
    });
    return this.toDto(await this.load(id), admin);
  }

  async adminList(admin: User, query: { status?: OrderStatus | 'issues'; page?: number }) {
    const where: Prisma.OrderWhereInput =
      query.status === 'issues' ? { status: 'delivered', issueReason: { not: null } } : query.status ? { status: query.status } : {};
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({ where, include: orderInclude, orderBy: { createdAt: 'desc' }, skip: ((query.page ?? 1) - 1) * PAGE_SIZE, take: PAGE_SIZE }),
      this.prisma.order.count({ where }),
    ]);
    return { items: rows.map((o) => this.toDto(o, admin)), total };
  }

  // ---------- reading ----------

  private async load(id: string): Promise<FullOrder> {
    return this.prisma.order.findUniqueOrThrow({ where: { id }, include: orderInclude });
  }

  async get(user: User, id: string): Promise<Order> {
    await this.expireUnpaid();
    await this.findFor(user, id);
    return this.toDto(await this.load(id), user);
  }

  async mine(user: User): Promise<Order[]> {
    await this.expireUnpaid();
    const rows = await this.prisma.order.findMany({ where: { buyerId: user.id }, include: orderInclude, orderBy: { createdAt: 'desc' }, take: 100 });
    return rows.map((o) => this.toDto(o, user));
  }

  /** Incoming orders: only ones whose deposit was paid. */
  async selling(user: User): Promise<Order[]> {
    const rows = await this.prisma.order.findMany({
      where: { sellerId: user.id, status: { not: 'pending_deposit' }, events: { some: { status: 'deposit_paid' } } },
      include: orderInclude,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map((o) => this.toDto(o, user));
  }

  private toDto(o: FullOrder, viewer: User): Order {
    const sellerSide = viewer.role === 'admin' || viewer.id === o.sellerId;
    return {
      id: o.id,
      number: o.number,
      status: o.status,
      fundsStatus: o.fundsStatus,
      items: o.items.map((i) => lineDto({ ...i, coverImageId: i.listing.media[0]?.uploadId ?? null })),
      itemsTotal: o.itemsTotal.toFixed(3),
      delivery: o.delivery,
      distanceKm: o.distanceKm,
      deliveryFee: o.deliveryFee.toFixed(3),
      buyerFee: o.buyerFee.toFixed(3),
      depositPercent: o.depositPercent.toNumber(),
      depositAmount: o.depositAmount.toFixed(3),
      remainingAmount: o.remainingAmount.toFixed(3),
      remainingPaidVia: o.remainingPaidVia as Order['remainingPaidVia'],
      address: o.address as unknown as AddressInput,
      seller: { id: o.sellerId, businessName: o.seller.businessName ?? o.seller.name ?? '' },
      buyer: { id: o.buyerId, name: o.buyer.name, phone: o.buyer.phone },
      cancelReason: o.cancelReason,
      cancelledBy: o.cancelledBy,
      issueReason: o.issueReason,
      deliverySpeed: o.deliverySpeed === 'same_day' ? 'same_day' : 'next_day',
      depositDueAt: o.depositDueAt.toISOString(),
      events: o.events.map((e) => ({ status: e.status, note: e.note, createdAt: e.createdAt.toISOString() })),
      warehouse: o.shipment?.stage ? { at: o.shipment.warehouseAt?.toISOString() ?? null } : null,
      createdAt: o.createdAt.toISOString(),
      // What the platform keeps and what the seller gets is not the buyer's business.
      reviewed: o.reviews.some((r) => r.authorId === viewer.id),
      ...(sellerSide ? { commissionAmount: o.commissionAmount.toFixed(3), sellerPayout: o.sellerPayout.toFixed(3) } : {}),
    };
  }
}
