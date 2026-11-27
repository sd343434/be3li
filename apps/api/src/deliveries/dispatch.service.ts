import { Injectable, Logger } from '@nestjs/common';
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

    // Same-day: tell every courier on shift; whoever accepts first carries it.
    if (delivery.broadcast) {
      const onShift = await this.prisma.courierProfile.findMany({
        where: { isAvailable: true, userId: { notIn: delivery.rejectedBy }, user: { role: 'courier', isActive: true } },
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
        where: { id: delivery.id, status: { in: ['unassigned', 'offered'] } },
        data: { status: 'offered', courierId },
      });
      if (moved.count === 0) throw new ApiError(409, 'delivery_state_invalid', 'This task is already with a courier');
      const order = await tx.order.findUniqueOrThrow({ where: { id: delivery.orderId } });
      await this.notifications.notify(courierId, 'delivery_offered', { number: order.number, orderId: order.id }, tx);
    });
  }
}
