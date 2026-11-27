import { Inject, Injectable, Logger } from '@nestjs/common';
import { Prisma, type Order as DbOrder, type OrderEvent, type OrderStatus, type User } from '@prisma/client';
import type { AddressInput, CartLine, CheckoutQuote, Order, OrderItemInput } from '@be3li/shared';
import { ApiError } from '../common/api-error';
import { normalizePhone } from '../common/phone';
import { ENV, type Env } from '../config/env';
import { toCard, cardInclude, PUBLIC_LISTING } from '../listings/listings.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PAYMENT_PROVIDER, type PaymentProvider } from '../payments/payment.provider';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { deliveryFee, distanceKm, orderAmounts, type Amounts } from './money';

type Tx = Prisma.TransactionClient;
type FullOrder = DbOrder & {
  events: OrderEvent[];
  buyer: User;
  seller: User;
  listing: { media: { uploadId: string }[] };
};

const orderInclude = {
  events: { orderBy: { createdAt: 'asc' as const } },
  buyer: true,
  seller: true,
  listing: { select: { media: { orderBy: { order: 'asc' as const }, take: 1, select: { uploadId: true } } } },
};

const PAGE_SIZE = 25;
const invalid = (message: string) => new ApiError(400, 'order_invalid', message);
const wrongState = (message = 'The order is not in a state that allows this') => new ApiError(409, 'order_state_invalid', message);
const notFound = () => new ApiError(404, 'not_found', 'Order not found');

interface PricedLine {
  listingId: string;
  sellerId: string;
  title: string;
  quantity: number;
  delivery: boolean;
  distanceKm: number | null;
  pickup: { lat: number; lng: number; address: string } | null;
  amounts: Amounts;
  depositPercent: number;
  commissionPercent: number;
}

@Injectable()
export class OrdersService {
  private readonly logger = new Logger('Orders');

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
    @Inject(PAYMENT_PROVIDER) private readonly payments: PaymentProvider,
    @Inject(ENV) private readonly env: Env,
  ) {}

  // ---------- addresses ----------

  listAddresses(user: User) {
    return this.prisma.address.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' } });
  }

  createAddress(user: User, input: AddressInput) {
    const phone = normalizePhone(input.phone, this.env.defaultPhoneRegion);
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
  private async purchasable(user: User, listingId: string, quantity: number) {
    if (user.role !== 'buyer' && user.role !== 'seller') throw new ApiError(403, 'forbidden', 'Only buyers can order');
    const listing = await this.prisma.listing.findFirst({
      where: { AND: [PUBLIC_LISTING, { id: listingId }] },
      include: { category: true },
    });
    if (!listing) throw new ApiError(404, 'not_found', 'Listing not found');
    if (listing.sellerId === user.id) throw new ApiError(403, 'own_listing', 'You cannot buy your own listing');
    // Real estate is contact-only: no online purchase and no delivery.
    if (listing.category.isRealEstate) throw invalid('Real-estate listings cannot be bought online');
    if (listing.quantity < quantity) throw new ApiError(409, 'out_of_stock', 'Not enough stock');
    return listing;
  }

  private async price(user: User, items: OrderItemInput[], address: { lat: number; lng: number }): Promise<PricedLine[]> {
    if (new Set(items.map((i) => i.listingId)).size !== items.length) throw invalid('The same listing appears twice');
    const settings = await this.settings.all();
    const lines: PricedLine[] = [];
    for (const item of items) {
      const listing = await this.purchasable(user, item.listingId, item.quantity);
      let km: number | null = null;
      let fee = new Prisma.Decimal(0);
      let pickup: PricedLine['pickup'] = null;
      const application = await this.prisma.sellerApplication.findFirst({
        where: { userId: listing.sellerId, status: 'approved' },
        orderBy: { createdAt: 'desc' },
      });
      if (application) pickup = { lat: application.pickupLat, lng: application.pickupLng, address: application.pickupAddress };
      if (listing.deliveryEnabled) {
        // Delivery is priced from the seller's pickup point to the buyer's address.
        if (!pickup) throw invalid('This seller has no pickup location yet');
        km = Math.round(distanceKm(pickup, address) * 10) / 10;
        fee = deliveryFee(km, settings.deliveryBaseFee, settings.deliveryFeePerKm);
      }
      lines.push({
        listingId: listing.id,
        sellerId: listing.sellerId,
        title: listing.title,
        quantity: item.quantity,
        delivery: listing.deliveryEnabled,
        distanceKm: km,
        pickup,
        depositPercent: settings.depositPercent,
        commissionPercent: settings.commissionPercent,
        amounts: orderAmounts({
          unitPrice: listing.price,
          quantity: item.quantity,
          deliveryFee: fee,
          depositPercent: settings.depositPercent,
          commissionPercent: settings.commissionPercent,
        }),
      });
    }
    return lines;
  }

  private async address(user: User, addressId: string) {
    const address = await this.prisma.address.findFirst({ where: { id: addressId, userId: user.id } });
    if (!address) throw new ApiError(400, 'address_invalid', 'Choose a delivery address');
    return address;
  }

  async quote(user: User, items: OrderItemInput[], addressId: string): Promise<CheckoutQuote> {
    const lines = await this.price(user, items, await this.address(user, addressId));
    const sum = (pick: (a: Amounts) => Prisma.Decimal) => lines.reduce((total, l) => total.add(pick(l.amounts)), new Prisma.Decimal(0)).toFixed(3);
    return {
      lines: lines.map((l) => ({
        listingId: l.listingId,
        title: l.title,
        quantity: l.quantity,
        delivery: l.delivery,
        distanceKm: l.distanceKm,
        depositPercent: l.depositPercent,
        unitPrice: l.amounts.unitPrice.toFixed(3),
        itemsTotal: l.amounts.itemsTotal.toFixed(3),
        deliveryFee: l.amounts.deliveryFee.toFixed(3),
        depositAmount: l.amounts.depositAmount.toFixed(3),
        remainingAmount: l.amounts.remainingAmount.toFixed(3),
      })),
      depositTotal: sum((a) => a.depositAmount),
      remainingTotal: sum((a) => a.remainingAmount),
    };
  }

  // ---------- placing and paying ----------

  /** One order per item. Each waits for its deposit; nothing is reserved or confirmed yet. */
  async place(user: User, items: OrderItemInput[], addressId: string): Promise<Order[]> {
    const address = await this.address(user, addressId);
    const lines = await this.price(user, items, address);
    const snapshot: AddressInput = { label: address.label, city: address.city, details: address.details, phone: address.phone, lat: address.lat, lng: address.lng };

    const ids = await this.prisma.$transaction(async (tx) => {
      const created: string[] = [];
      for (const line of lines) {
        const order = await tx.order.create({
          data: {
            buyerId: user.id,
            sellerId: line.sellerId,
            listingId: line.listingId,
            listingTitle: line.title,
            quantity: line.quantity,
            delivery: line.delivery,
            distanceKm: line.distanceKm,
            depositPercent: line.depositPercent,
            commissionPercent: line.commissionPercent,
            ...line.amounts,
            address: snapshot as unknown as Prisma.InputJsonValue,
            pickup: (line.pickup ?? {}) as Prisma.InputJsonValue,
            events: { create: { status: 'pending_deposit', actorId: user.id } },
          },
        });
        created.push(order.id);
      }
      await tx.cartItem.deleteMany({ where: { userId: user.id, listingId: { in: lines.map((l) => l.listingId) } } });
      return created;
    });
    return Promise.all(ids.map((id) => this.load(id).then((o) => this.toDto(o, user))));
  }

  /**
   * Pays the deposit: reserves the stock, charges the buyer, then confirms the
   * order. If the charge fails the stock goes back; if confirming fails after a
   * successful charge, the charge is refunded.
   */
  async payDeposit(user: User, id: string): Promise<Order> {
    const order = await this.prisma.order.findFirst({ where: { id, buyerId: user.id } });
    if (!order) throw notFound();
    if (order.status !== 'pending_deposit') throw wrongState('The deposit was already paid or the order was cancelled');
    const { currency } = await this.settings.all();

    // The listing must still be on sale, and the stock is taken atomically.
    const reserved = await this.prisma.listing.updateMany({
      where: { AND: [PUBLIC_LISTING, { id: order.listingId, quantity: { gte: order.quantity } }] },
      data: { quantity: { decrement: order.quantity } },
    });
    if (reserved.count === 0) throw new ApiError(409, 'out_of_stock', 'This item is no longer available');
    const release = () => this.prisma.listing.update({ where: { id: order.listingId }, data: { quantity: { increment: order.quantity } } });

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
  async payRemaining(user: User, id: string): Promise<Order> {
    const order = await this.prisma.order.findFirst({ where: { id, buyerId: user.id } });
    if (!order) throw notFound();
    const payable: OrderStatus[] = ['deposit_paid', 'seller_confirmed', 'picked_up', 'out_for_delivery'];
    if (!payable.includes(order.status) || order.remainingPaidVia) throw wrongState('The remaining amount cannot be paid now');
    const { currency } = await this.settings.all();

    // Claim first so two taps cannot charge twice.
    const claimed = await this.prisma.order.updateMany({ where: { id, remainingPaidVia: null, status: { in: payable } }, data: { remainingPaidVia: 'online' } });
    if (claimed.count === 0) throw wrongState('The remaining amount cannot be paid now');
    const unclaim = () => this.prisma.order.update({ where: { id }, data: { remainingPaidVia: null } });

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
      if (!payment.providerRef) continue;
      const refund = await this.payments.refund({ chargeRef: payment.providerRef, amount: payment.amount.toFixed(3), currency });
      await tx.payment.create({ data: { orderId: order.id, kind: 'refund', amount: payment.amount, currency, provider: this.payments.name, providerRef: refund.ref, status: 'succeeded' } });
    }
    // Stock was only taken once the deposit was paid.
    if (order.status !== 'pending_deposit') {
      await tx.listing.update({ where: { id: order.listingId }, data: { quantity: { increment: order.quantity } } });
    }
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
    await this.prisma.$transaction((tx) => this.move(tx, order, ['deposit_paid'], 'seller_confirmed', user.id));
    return this.toDto(await this.load(id), user);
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
      if (to === 'picked_up') await this.move(tx, order, ['seller_confirmed'], 'picked_up', admin.id);
      else if (to === 'out_for_delivery') await this.move(tx, order, ['picked_up'], 'out_for_delivery', admin.id);
      else await this.deliver(tx, order, admin.id);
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
    await this.findFor(user, id);
    return this.toDto(await this.load(id), user);
  }

  async mine(user: User): Promise<Order[]> {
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
      listingId: o.listingId,
      listingTitle: o.listingTitle,
      coverImageId: o.listing.media[0]?.uploadId ?? null,
      quantity: o.quantity,
      unitPrice: o.unitPrice.toFixed(3),
      itemsTotal: o.itemsTotal.toFixed(3),
      delivery: o.delivery,
      distanceKm: o.distanceKm,
      deliveryFee: o.deliveryFee.toFixed(3),
      depositPercent: o.depositPercent.toNumber(),
      depositAmount: o.depositAmount.toFixed(3),
      remainingAmount: o.remainingAmount.toFixed(3),
      remainingPaidVia: o.remainingPaidVia as Order['remainingPaidVia'],
      address: o.address as unknown as AddressInput,
      seller: { id: o.sellerId, businessName: o.seller.businessName ?? o.seller.name ?? '' },
      buyer: { id: o.buyerId, name: o.buyer.name, phone: o.buyer.phone },
      cancelReason: o.cancelReason,
      issueReason: o.issueReason,
      events: o.events.map((e) => ({ status: e.status, note: e.note, createdAt: e.createdAt.toISOString() })),
      createdAt: o.createdAt.toISOString(),
      // What the platform keeps and what the seller gets is not the buyer's business.
      ...(sellerSide ? { commissionAmount: o.commissionAmount.toFixed(3), sellerPayout: o.sellerPayout.toFixed(3) } : {}),
    };
  }
}
