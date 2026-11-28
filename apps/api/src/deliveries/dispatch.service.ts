import { Injectable, Logger } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import type { Delivery } from '@prisma/client';
import { ApiError } from '../common/api-error';
import { NotificationsService } from '../notifications/notifications.service';
import { distanceKm } from '../orders/money';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';

/**
 * Hands a delivery task to whoever will carry it. Today that is be3li's own
 * couriers; an outside delivery company can be plugged in behind the same
 * interface later.
 */
export interface DeliveryProvider {
  readonly name: string;
  /** Called when a task needs a courier (new, or rejected by the last one). */
  dispatch(deliveryId: string): Promise<void>;
}

export const DELIVERY_PROVIDER = Symbol('DELIVERY_PROVIDER');

/** be3li's own couriers: offers the task to the nearest available one when auto-assign is on. */
@Injectable()
export class DispatchService implements DeliveryProvider {
  readonly name = 'in-house';
  private readonly logger = new Logger('Dispatch');

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
  ) {}

  async dispatch(deliveryId: string): Promise<void> {
    const delivery = await this.prisma.delivery.findUnique({ where: { id: deliveryId }, include: { order: true } });
    if (!delivery || delivery.status !== 'unassigned') return;

    // A task already with a delivery company waits for that company's dispatcher (or its own system).
    if (delivery.companyId) return;
    // A company that covers the seller's governorate, and takes this kind of order automatically, gets it.
    const seller = await this.prisma.sellerApplication.findFirst({ where: { userId: delivery.order.sellerId, status: 'approved' }, orderBy: { createdAt: 'desc' } });
    const company = seller?.governorate
      ? await this.prisma.deliveryCompany.findFirst({
          where: { isActive: true, governorates: { has: seller.governorate }, ...(delivery.broadcast ? { autoSameDay: true } : { autoAssign: true }) },
          orderBy: { createdAt: 'asc' },
        })
      : null;
    if (company) return this.handToCompany(delivery.id, company.id);

    // Same-day with no company for it: tell every courier on shift; whoever accepts first carries it.
    if (delivery.broadcast) {
      const onShift = await this.prisma.courierProfile.findMany({
        // Company drivers take their company's tasks only.
        where: { isAvailable: true, companyId: null, userId: { notIn: delivery.rejectedBy }, user: { role: 'courier', isActive: true } },
        select: { userId: true },
      });
      for (const courier of onShift) {
        await this.notifications.notify(courier.userId, 'delivery_offered', { number: delivery.order.number, orderId: delivery.orderId });
      }
      return;
    }

    const { autoAssign } = await this.settings.all();
    if (!autoAssign) return; // stays unassigned until the admin team assigns it
    const pickup = delivery.order.pickup as { lat?: number; lng?: number };
    if (typeof pickup.lat !== 'number' || typeof pickup.lng !== 'number') return;

    // Couriers on shift with a known position, who have not turned this task down.
    const candidates = await this.prisma.courierProfile.findMany({
      where: {
        isAvailable: true,
        lastLat: { not: null },
        lastLng: { not: null },
        userId: { notIn: delivery.rejectedBy },
        // Company drivers take their company's tasks only.
        companyId: null,
        user: { role: 'courier', isActive: true },
      },
    });
    const nearest = candidates
      .map((c) => ({ id: c.userId, km: distanceKm({ lat: c.lastLat!, lng: c.lastLng! }, { lat: pickup.lat!, lng: pickup.lng! }) }))
      .sort((a, b) => a.km - b.km)[0];
    if (!nearest) {
      this.logger.log(`No available courier for order ${delivery.order.number}; left for manual assignment`);
      return;
    }
    await this.offer(delivery, nearest.id);
  }

  /** Offers the task to one courier, who then accepts or rejects it. */
  async offer(delivery: Pick<Delivery, 'id' | 'orderId'>, courierId: string): Promise<void> {
    const courier = await this.prisma.user.findFirst({ where: { id: courierId, role: 'courier', isActive: true }, include: { courierProfile: true } });
    if (!courier?.courierProfile) throw new ApiError(400, 'courier_invalid', 'Choose an active courier');

    await this.prisma.$transaction(async (tx) => {
      // Only a task nobody has accepted yet can be (re)offered.
      const moved = await tx.delivery.updateMany({
        where: { id: delivery.id, status: { in: ['unassigned', 'offered', 'at_warehouse'] } },
        data: { status: 'offered', courierId },
      });
      if (moved.count === 0) throw new ApiError(409, 'delivery_state_invalid', 'This task is already with a courier');
      const order = await tx.order.findUniqueOrThrow({ where: { id: delivery.orderId } });
      await this.notifications.notify(courierId, 'delivery_offered', { number: order.number, orderId: order.id }, tx);
    });
  }

  /**
   * Hands a task to a delivery company. Its dispatcher then gives it to one of
   * its drivers; a company on its own system is told through its webhook (and
   * can always ask the partner API).
   */
  async handToCompany(deliveryId: string, companyId: string): Promise<void> {
    const company = await this.prisma.deliveryCompany.findFirst({ where: { id: companyId, isActive: true }, include: { dispatchers: true } });
    if (!company) throw new ApiError(400, 'company_invalid', 'Choose an active delivery company');
    const current = await this.prisma.delivery.findUnique({ where: { id: deliveryId }, include: { order: true } });
    // A company with drivers on the app moves next-day orders in two legs through its warehouse;
    // same-day orders go straight from the seller to the buyer with one driver.
    const stage = company.mode === 'app' && current?.order.deliverySpeed !== 'same_day' ? 'pickup' : null;
    const order = await this.prisma.$transaction(async (tx) => {
      const moved = await tx.delivery.updateMany({
        where: { id: deliveryId, status: { in: ['unassigned', 'offered'] } },
        data: { status: 'unassigned', stage, companyId, courierId: null, broadcast: false, externalDriverName: null, externalDriverPhone: null },
      });
      if (moved.count === 0) throw new ApiError(409, 'delivery_state_invalid', 'This task is already with a courier');
      const delivery = await tx.delivery.findUniqueOrThrow({ where: { id: deliveryId }, include: { order: true } });
      for (const dispatcher of company.dispatchers) {
        await this.notifications.notify(dispatcher.id, 'delivery_offered', { number: delivery.order.number, orderId: delivery.orderId }, tx);
      }
      return delivery.order;
    });
    if (company.mode === 'api' && company.webhookUrl) void this.pushWebhook(company, { event: 'delivery.assigned', deliveryId, orderNumber: order.number });
  }

  /** Tells a partner's system something happened. Signed, short-lived, and never allowed to break our own flow. */
  private async pushWebhook(company: { webhookUrl: string | null; webhookSecret: string | null; name: string }, payload: object): Promise<void> {
    try {
      const body = JSON.stringify(payload);
      const signature = createHmac('sha256', company.webhookSecret ?? '').update(body).digest('hex');
      await fetch(company.webhookUrl!, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Be3li-Signature': signature }, body, signal: AbortSignal.timeout(5000) });
    } catch (e) {
      this.logger.warn(`Webhook to ${company.name} failed: ${e}`);
    }
  }
}
