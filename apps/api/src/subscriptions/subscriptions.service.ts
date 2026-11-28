import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { Prisma, type Subscription, type SubscriptionPlan, type User } from '@prisma/client';
import type { AdminSubscriber, PaymentMethod, SubscriptionInfo, SubscriptionPlan as PlanDto, SubscriptionPlanInput } from '@be3li/shared';
import { ApiError } from '../common/api-error';
import { ENV, type Env } from '../config/env';
import { NotificationsService } from '../notifications/notifications.service';
import { PAYMENT_PROVIDER, type PaymentProvider } from '../payments/payment.provider';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { WalletService } from '../wallet/wallet.service';

type Tx = Prisma.TransactionClient;
type WithPlan = Subscription & { plan: SubscriptionPlan };

/** After the paid month ends, listings stay up this long while the seller pays. */
export const GRACE_DAYS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;
const SWEEP_EVERY_MS = 60 * 1000;

const DEFAULT_PLANS = [
  { nameAr: 'الأساسية', nameEn: 'Basic', price: 5, maxListings: 3, sortOrder: 1 },
  { nameAr: 'المتقدمة', nameEn: 'Plus', price: 10, maxListings: 10, sortOrder: 2 },
  { nameAr: 'المفتوحة', nameEn: 'Unlimited', price: 20, maxListings: null, sortOrder: 3 },
];

const invalid = (message: string) => new ApiError(400, 'subscription_invalid', message);

/** The same day next month (the 31st becomes the last day of a shorter month). */
export function addMonth(from: Date): Date {
  const next = new Date(from);
  const day = next.getUTCDate();
  next.setUTCDate(1);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const last = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
  next.setUTCDate(Math.min(day, last));
  return next;
}

const planDto = (p: SubscriptionPlan): PlanDto => ({
  id: p.id,
  nameAr: p.nameAr,
  nameEn: p.nameEn,
  price: p.price.toFixed(3),
  maxListings: p.maxListings,
  sortOrder: p.sortOrder,
  isActive: p.isActive,
});

/** Real-estate subscriptions: monthly packages, a 3-day grace, renewal from the wallet. */
@Injectable()
export class SubscriptionsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Subscriptions');
  private sweeper?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly wallet: WalletService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
    @Inject(PAYMENT_PROVIDER) private readonly payments: PaymentProvider,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onModuleInit() {
    if (this.env.nodeEnv === 'test') return;
    this.sweeper = setInterval(() => void this.tick().catch((e) => this.logger.error(`Subscription sweep failed: ${e}`)), SWEEP_EVERY_MS);
    this.sweeper.unref();
  }

  onModuleDestroy() {
    if (this.sweeper) clearInterval(this.sweeper);
  }

  // ---------- plans ----------

  /** The packages on offer. The first call on an empty platform creates the starting three. */
  async plans(includeInactive = false): Promise<PlanDto[]> {
    if ((await this.prisma.subscriptionPlan.count()) === 0) {
      await this.prisma.subscriptionPlan.createMany({ data: DEFAULT_PLANS });
    }
    const rows = await this.prisma.subscriptionPlan.findMany({ where: includeInactive ? {} : { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { price: 'asc' }] });
    return rows.map(planDto);
  }

  private planData(input: SubscriptionPlanInput) {
    const nameAr = (input.nameAr ?? '').trim();
    const nameEn = (input.nameEn ?? '').trim();
    if (nameAr.length < 2 || nameEn.length < 2) throw invalid('A plan needs an Arabic and an English name');
    const price = new Prisma.Decimal(Number.isFinite(Number(input.price)) ? input.price : -1);
    if (price.lte(0) || price.gt(100000) || price.decimalPlaces() > 3) throw invalid('The price must be a positive amount');
    const maxListings = input.maxListings ?? null;
    if (maxListings !== null && (!Number.isInteger(maxListings) || maxListings < 1 || maxListings > 100000)) throw invalid('The listing limit must be a whole number, or empty for unlimited');
    return { nameAr, nameEn, price, maxListings, sortOrder: input.sortOrder ?? 0, isActive: input.isActive ?? true };
  }

  async createPlan(input: SubscriptionPlanInput): Promise<PlanDto> {
    await this.plans(true);
    return planDto(await this.prisma.subscriptionPlan.create({ data: this.planData(input) }));
  }

  /** A new price applies from each subscriber's next payment; what they already paid for stands. */
  async updatePlan(id: string, input: SubscriptionPlanInput): Promise<PlanDto> {
    const existing = await this.prisma.subscriptionPlan.findUnique({ where: { id } });
    if (!existing) throw new ApiError(404, 'not_found', 'Plan not found');
    return planDto(await this.prisma.subscriptionPlan.update({ where: { id }, data: this.planData(input) }));
  }

  // ---------- a seller's subscription ----------

  private async liveCount(tx: Tx, userId: string): Promise<number> {
    return tx.listing.count({ where: { sellerId: userId, status: { in: ['active', 'hidden'] }, category: { isRealEstate: true } } });
  }

  private info(sub: WithPlan | null, used: number): SubscriptionInfo {
    if (!sub) return { status: 'none', plan: null, periodEnd: null, graceEndsAt: null, autoRenew: false, listingsUsed: used };
    return {
      status: sub.status as SubscriptionInfo['status'],
      plan: planDto(sub.plan),
      periodEnd: sub.periodEnd.toISOString(),
      graceEndsAt: new Date(sub.periodEnd.getTime() + GRACE_DAYS * DAY_MS).toISOString(),
      autoRenew: sub.autoRenew,
      listingsUsed: used,
    };
  }

  async mine(user: User): Promise<SubscriptionInfo> {
    await this.tick(new Date(), user.id);
    const sub = await this.prisma.subscription.findUnique({ where: { userId: user.id }, include: { plan: true } });
    return this.info(sub, await this.liveCount(this.prisma, user.id));
  }

  /**
   * Checked when a real-estate listing is published: the paid month must still
   * be running (the grace keeps listings up, it does not open new ones), and
   * the plan must have room.
   */
  async assertCanPublish(seller: User, excludingListingId?: string): Promise<void> {
    await this.tick(new Date(), seller.id);
    const sub = await this.prisma.subscription.findUnique({ where: { userId: seller.id }, include: { plan: true } });
    if (!sub || sub.status !== 'active') throw new ApiError(403, 'real_estate_subscription_required', 'Real-estate listings need an active subscription');
    if (sub.plan.maxListings === null) return;
    const used = await this.prisma.listing.count({
      where: { sellerId: seller.id, status: { in: ['active', 'hidden'] }, category: { isRealEstate: true }, ...(excludingListingId ? { id: { not: excludingListingId } } : {}) },
    });
    if (used >= sub.plan.maxListings) throw new ApiError(409, 'subscription_limit_reached', `Your plan allows ${sub.plan.maxListings} real-estate listings`);
  }

  /** Records one paid month and returns the row; the caller has already taken the money (or does so in `tx`). */
  private async extend(tx: Tx, userId: string, plan: SubscriptionPlan, pay: { provider: string; providerRef?: string; automatic: boolean; currency: string; autoRenew?: boolean }, now: Date) {
    const current = await tx.subscription.findUnique({ where: { userId } });
    // Paid during the month or the grace: the new month follows the old one, so the grace days are not free.
    // Paid after the listings were hidden: a fresh month starts today.
    const start = current && current.status !== 'expired' ? current.periodEnd : now;
    const periodEnd = addMonth(start);
    const data = { planId: plan.id, status: 'active', periodEnd, ...(pay.autoRenew === undefined ? {} : { autoRenew: pay.autoRenew }) };
    const sub = current
      ? await tx.subscription.update({ where: { userId }, data })
      : await tx.subscription.create({ data: { userId, ...data } });
    await tx.subscriptionPayment.create({
      data: { subscriptionId: sub.id, planId: plan.id, amount: plan.price, currency: pay.currency, provider: pay.provider, providerRef: pay.providerRef, automatic: pay.automatic, periodStart: start, periodEnd },
    });
    await this.notifications.notify(userId, 'subscription_renewed', { title: plan.nameAr }, tx);
    return sub;
  }

  /** Subscribes, renews early, or switches plan: one paid month on the chosen plan. */
  async subscribe(user: User, planId: string, requested?: PaymentMethod, autoRenew?: boolean): Promise<SubscriptionInfo> {
    const method = await this.settings.paymentMethod(requested);
    if (user.role !== 'seller' || user.sellerStatus !== 'approved') throw new ApiError(403, 'seller_not_approved', 'Only approved sellers can subscribe');
    await this.tick(new Date(), user.id);
    const plan = await this.prisma.subscriptionPlan.findFirst({ where: { id: planId, isActive: true } });
    if (!plan) throw invalid('Choose one of the available plans');
    // Moving to a smaller plan needs the listings to fit first.
    const used = await this.liveCount(this.prisma, user.id);
    if (plan.maxListings !== null && used > plan.maxListings) {
      throw new ApiError(409, 'subscription_limit_reached', `This plan allows ${plan.maxListings} listings and you have ${used}`);
    }
    const { currency } = await this.settings.all();
    const now = new Date();

    if (method === 'wallet') {
      await this.prisma.$transaction(async (tx) => {
        await this.wallet.move(tx, user.id, plan.price.neg(), 'subscription', { note: plan.nameAr });
        await this.extend(tx, user.id, plan, { provider: 'wallet', automatic: false, currency, autoRenew }, now);
      });
    } else {
      const charge = await this.payments.charge({ amount: plan.price.toFixed(3), currency, reference: `subscription-${user.id}` });
      if (!charge.ok) throw new ApiError(402, 'payment_failed', charge.reason);
      try {
        await this.prisma.$transaction((tx) => this.extend(tx, user.id, plan, { provider: this.payments.name, providerRef: charge.ref, automatic: false, currency, autoRenew }, now));
      } catch (e) {
        await this.payments.refund({ chargeRef: charge.ref, amount: plan.price.toFixed(3), currency }).catch((err) => this.logger.error(`Subscription refund failed: ${err}`));
        throw e;
      }
    }
    return this.mine(user);
  }

  async setAutoRenew(user: User, autoRenew: boolean): Promise<SubscriptionInfo> {
    const changed = await this.prisma.subscription.updateMany({ where: { userId: user.id }, data: { autoRenew } });
    if (changed.count === 0) throw invalid('Subscribe first');
    // Turning it on while a payment is due pays it now, if the balance allows.
    return this.mine(user);
  }

  // ---------- the clock ----------

  /** Tries to pay one due month from the wallet. Quietly does nothing when the balance is short. */
  private async renewFromWallet(sub: WithPlan, now: Date): Promise<boolean> {
    if (!sub.plan.isActive) return false;
    const { currency } = await this.settings.all();
    try {
      await this.prisma.$transaction(async (tx) => {
        // Only if it is still due: two passes at once must not charge twice.
        const due = await tx.subscription.updateMany({ where: { id: sub.id, autoRenew: true, periodEnd: { lte: now } }, data: { updatedAt: now } });
        if (due.count === 0) throw new ApiError(409, 'subscription_invalid', 'Not due');
        await this.wallet.move(tx, sub.userId, sub.plan.price.neg(), 'subscription', { note: sub.plan.nameAr });
        await this.extend(tx, sub.userId, sub.plan, { provider: 'wallet', automatic: true, currency }, now);
      });
      return true;
    } catch (e) {
      if (e instanceof ApiError) return false; // not enough balance yet, or already paid
      throw e;
    }
  }

  /**
   * What happens because time passed: a finished month renews from the wallet
   * when it can; otherwise it enters its 3-day grace, and after that the
   * seller's real-estate listings leave the market until they pay.
   * `onlyUserId` runs it for one seller (after a top-up, or before a check).
   */
  async tick(now = new Date(), onlyUserId?: string): Promise<void> {
    const scope = onlyUserId ? { userId: onlyUserId } : {};
    const due = await this.prisma.subscription.findMany({ where: { ...scope, periodEnd: { lte: now } }, include: { plan: true }, take: 500 });
    const graceStart = new Date(now.getTime() - GRACE_DAYS * DAY_MS);
    for (const sub of due) {
      if (sub.autoRenew && (await this.renewFromWallet(sub, now))) continue;
      const next = sub.periodEnd <= graceStart ? 'expired' : 'grace';
      if (sub.status === next) continue;
      await this.prisma.$transaction(async (tx) => {
        const moved = await tx.subscription.updateMany({ where: { id: sub.id, status: sub.status, periodEnd: sub.periodEnd }, data: { status: next } });
        if (moved.count === 0) return;
        await this.notifications.notify(sub.userId, next === 'grace' ? 'subscription_grace' : 'subscription_expired', { title: sub.plan.nameAr }, tx);
      });
    }
  }

  // ---------- admin ----------

  async subscribers(): Promise<AdminSubscriber[]> {
    await this.tick();
    const rows = await this.prisma.subscription.findMany({ include: { plan: true, user: true }, orderBy: { periodEnd: 'asc' }, take: 500 });
    return rows.map((r) => ({
      userId: r.userId,
      businessName: r.user.businessName ?? r.user.name ?? '',
      phone: r.user.phone,
      planNameAr: r.plan.nameAr,
      planNameEn: r.plan.nameEn,
      status: r.status as AdminSubscriber['status'],
      periodEnd: r.periodEnd.toISOString(),
      autoRenew: r.autoRenew,
    }));
  }
}
