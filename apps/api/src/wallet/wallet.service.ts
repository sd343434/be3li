import { Inject, Injectable } from '@nestjs/common';
import { Prisma, type User } from '@prisma/client';
import type { AdminTopUpRequest, TopUpRequest, Wallet, WalletTransactionKind } from '@be3li/shared';
import { NotificationsService } from '../notifications/notifications.service';
import { ApiError } from '../common/api-error';
import { PAYMENT_PROVIDER, type PaymentProvider } from '../payments/payment.provider';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { toUserDto } from '../users/user.dto';

type Tx = Prisma.TransactionClient;
const TOPUP_MIN = 1;
const TOPUP_MAX = 1000;

/** The user's balance: topped up online, spent on deposits and remaining amounts. */
@Injectable()
export class WalletService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    @Inject(PAYMENT_PROVIDER) private readonly payments: PaymentProvider,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * Changes a balance and writes the matching entry, inside the caller's
   * transaction. A debit larger than the balance fails without changing anything.
   */
  async move(
    tx: Tx,
    userId: string,
    amount: Prisma.Decimal,
    kind: WalletTransactionKind,
    details: { orderId?: string; note?: string } = {},
  ): Promise<void> {
    if (amount.isZero()) return;
    const changed = await tx.user.updateMany({
      // The balance check and the change happen in one statement, so two
      // payments at the same moment cannot both spend the same money.
      where: { id: userId, ...(amount.isNegative() ? { walletBalance: { gte: amount.abs() } } : {}) },
      data: { walletBalance: { increment: amount } },
    });
    if (changed.count === 0) throw new ApiError(402, 'wallet_insufficient', 'Not enough wallet balance');
    const { walletBalance } = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { walletBalance: true } });
    await tx.walletTransaction.create({ data: { userId, kind, amount, balanceAfter: walletBalance, orderId: details.orderId, note: details.note } });
  }

  async get(user: User): Promise<Wallet> {
    const [fresh, rows] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { walletBalance: true } }),
      this.prisma.walletTransaction.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 50 }),
    ]);
    const orders = await this.prisma.order.findMany({ where: { id: { in: rows.map((r) => r.orderId).filter((x): x is string => !!x) } }, select: { id: true, number: true } });
    return {
      balance: fresh.walletBalance.toFixed(3),
      transactions: rows.map((r) => ({
        id: r.id,
        kind: r.kind as WalletTransactionKind,
        amount: r.amount.toFixed(3),
        balanceAfter: r.balanceAfter.toFixed(3),
        orderNumber: orders.find((o) => o.id === r.orderId)?.number ?? null,
        note: r.note,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  /** Adds money through the payment gateway. Nothing is credited unless the charge succeeds. */
  async topUp(user: User, amount: number): Promise<Wallet> {
    if (user.role !== 'buyer' && user.role !== 'seller') throw new ApiError(403, 'forbidden', 'Only buyers have a wallet');
    const value = new Prisma.Decimal(amount);
    if (!value.isFinite() || value.lt(TOPUP_MIN) || value.gt(TOPUP_MAX) || value.decimalPlaces() > 3) {
      throw new ApiError(400, 'wallet_invalid', `Top up between ${TOPUP_MIN} and ${TOPUP_MAX}`);
    }
    // Without a card gateway the wallet is filled by a transfer the admin team confirms.
    await this.settings.paymentMethod('card');
    const { currency } = await this.settings.all();
    const charge = await this.payments.charge({ amount: value.toFixed(3), currency, reference: `wallet-${user.id}` });
    if (!charge.ok) throw new ApiError(402, 'payment_failed', charge.reason);
    try {
      await this.prisma.$transaction((tx) => this.move(tx, user.id, value, 'topup'));
    } catch (e) {
      // The money was taken but could not be credited: give it back.
      await this.payments.refund({ chargeRef: charge.ref, amount: value.toFixed(3), currency }).catch(() => undefined);
      throw e;
    }
    return this.get(user);
  }

  /** The admin team adds to or takes from a wallet, always with a written reason. */
  async adjust(userId: string, amount: number, reason: string) {
    const value = new Prisma.Decimal(amount);
    if (!value.isFinite() || value.isZero() || value.abs().gt(100000) || value.decimalPlaces() > 3) {
      throw new ApiError(400, 'wallet_invalid', 'Enter a non-zero amount');
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new ApiError(404, 'not_found', 'User not found');
    await this.prisma.$transaction((tx) => this.move(tx, userId, value, 'adjustment', { note: reason }));
    return toUserDto(await this.prisma.user.findUniqueOrThrow({ where: { id: userId } }));
  }

  // ---------- top-up by transfer (CliQ) ----------

  private requestDto = (r: { id: string; amount: Prisma.Decimal; credited: Prisma.Decimal | null; status: string; note: string | null; createdAt: Date }): TopUpRequest => ({
    id: r.id,
    amount: r.amount.toFixed(3),
    credited: r.credited?.toFixed(3) ?? null,
    status: r.status as TopUpRequest['status'],
    note: r.note,
    createdAt: r.createdAt.toISOString(),
  });

  /** The user transferred money and sends the receipt; nothing is credited until an admin confirms it. */
  async requestTopUp(user: User, amount: number, receiptId: string): Promise<TopUpRequest> {
    if (user.role !== 'buyer' && user.role !== 'seller') throw new ApiError(403, 'forbidden', 'Only buyers have a wallet');
    const value = new Prisma.Decimal(Number.isFinite(amount) ? amount : 0);
    if (value.lt(TOPUP_MIN) || value.gt(TOPUP_MAX) || value.decimalPlaces() > 3) throw new ApiError(400, 'wallet_invalid', `Top up between ${TOPUP_MIN} and ${TOPUP_MAX}`);
    // The receipt must be this user's own upload, used for one request only.
    const receipt = await this.prisma.upload.findFirst({ where: { id: receiptId, ownerId: user.id, purpose: 'transfer_receipt' } });
    if (!receipt || (await this.prisma.topUpRequest.count({ where: { receiptId } })) > 0) throw new ApiError(400, 'wallet_invalid', 'Attach a photo of the transfer');
    if ((await this.prisma.topUpRequest.count({ where: { userId: user.id, status: 'pending' } })) >= 3) {
      throw new ApiError(409, 'topup_pending', 'You already have requests waiting for review');
    }
    return this.requestDto(await this.prisma.topUpRequest.create({ data: { userId: user.id, amount: value, receiptId } }));
  }

  async myTopUpRequests(user: User): Promise<TopUpRequest[]> {
    return (await this.prisma.topUpRequest.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 20 })).map(this.requestDto);
  }

  async adminTopUpRequests(status: 'pending' | 'approved' | 'rejected' = 'pending'): Promise<AdminTopUpRequest[]> {
    const rows = await this.prisma.topUpRequest.findMany({ where: { status }, include: { user: true }, orderBy: { createdAt: status === 'pending' ? 'asc' : 'desc' }, take: 200 });
    return rows.map((r) => ({ ...this.requestDto(r), receiptId: r.receiptId, userId: r.userId, userName: r.user.businessName ?? r.user.name ?? '', userPhone: r.user.phone }));
  }

  /** Confirms the transfer arrived and credits the wallet — with the amount that actually arrived, if it differs. */
  async approveTopUp(id: string, credited?: number): Promise<string> {
    return this.prisma.$transaction(async (tx) => {
      const request = await tx.topUpRequest.findUnique({ where: { id } });
      if (!request) throw new ApiError(404, 'not_found', 'Request not found');
      const value = credited === undefined ? request.amount : new Prisma.Decimal(Number.isFinite(credited) ? credited : 0);
      if (value.lte(0) || value.gt(TOPUP_MAX) || value.decimalPlaces() > 3) throw new ApiError(400, 'wallet_invalid', 'The confirmed amount is not valid');
      // Only a request still waiting can be approved, and only once.
      const moved = await tx.topUpRequest.updateMany({ where: { id, status: 'pending' }, data: { status: 'approved', credited: value, reviewedAt: new Date() } });
      if (moved.count === 0) throw new ApiError(409, 'topup_reviewed', 'This request was already reviewed');
      await this.move(tx, request.userId, value, 'topup', { note: 'CliQ' });
      await this.notifications.notify(request.userId, 'topup_approved', { title: value.toFixed(3) }, tx);
      return request.userId;
    });
  }

  async rejectTopUp(id: string, reason: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const request = await tx.topUpRequest.findUnique({ where: { id } });
      if (!request) throw new ApiError(404, 'not_found', 'Request not found');
      const moved = await tx.topUpRequest.updateMany({ where: { id, status: 'pending' }, data: { status: 'rejected', note: reason, reviewedAt: new Date() } });
      if (moved.count === 0) throw new ApiError(409, 'topup_reviewed', 'This request was already reviewed');
      await this.notifications.notify(request.userId, 'topup_rejected', { reason }, tx);
    });
  }
}
