import { Inject, Injectable } from '@nestjs/common';
import { SettingsService } from '../settings/settings.service';
import { Prisma, type CourierProfile, type Delivery, type DeliveryCompany, type Order, type OrderItem, type User } from '@prisma/client';
import type {
  AdminCourier,
  Courier,
  CourierHome,
  CourierInput,
  DeliveryStatus,
  DeliveryTask,
  DriverKind,
  OrderDelivery,
  Place,
  UploadRef,
} from '@be3li/shared';
import { ApiError } from '../common/api-error';
import { normalizePhone } from '../common/phone';
import { ENV, type Env } from '../config/env';
import { OrdersService } from '../orders/orders.service';
import { PrismaService } from '../prisma/prisma.service';
import { DispatchService } from './dispatch.service';

export type FullDelivery = Delivery & {
  order: Order & { items: OrderItem[]; buyer: User; seller: User };
  courier: User | null;
  company: DeliveryCompany | null;
};

export const taskInclude = { order: { include: { items: true, buyer: true, seller: true } }, courier: true, company: true };
const OPEN: DeliveryStatus[] = ['unassigned', 'offered', 'accepted', 'picked_up', 'at_warehouse', 'out_for_delivery'];
const wrongState = () => new ApiError(409, 'delivery_state_invalid', 'The task is not in a state that allows this');
const notFound = () => new ApiError(404, 'not_found', 'Task not found');
const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

function courierDto(user: User, profile: CourierProfile): Courier {
  return {
    id: user.id,
    phone: user.phone,
    name: user.name,
    isActive: user.isActive,
    companyName: profile.companyName,
    driverKind: profile.driverKind as DriverKind,
    vehicleType: profile.vehicleType,
    vehiclePlate: profile.vehiclePlate,
    isAvailable: profile.isAvailable,
    location:
      profile.lastLat !== null && profile.lastLng !== null && profile.lastLocationAt
        ? { lat: profile.lastLat, lng: profile.lastLng, at: profile.lastLocationAt.toISOString() }
        : null,
  };
}

export function taskDto(d: FullDelivery): DeliveryTask {
  const pickup = d.order.pickup as { lat?: number; lng?: number; address?: string };
  const address = d.order.address as { lat: number; lng: number; city: string; details: string; phone: string };
  const place = (lat: number, lng: number, text: string, name: string, phone: string): Place => ({ lat, lng, address: text, name, phone });
  return {
    id: d.id,
    orderId: d.orderId,
    orderNumber: d.order.number,
    status: d.status,
    stage: d.stage as DeliveryTask['stage'],
    speed: d.order.deliverySpeed === 'same_day' ? 'same_day' : 'next_day',
    pickup: place(pickup.lat ?? 0, pickup.lng ?? 0, pickup.address ?? '', d.order.seller.businessName ?? d.order.seller.name ?? '', d.order.seller.phone),
    dropoff: place(address.lat, address.lng, `${address.city} · ${address.details}`, d.order.buyer.name ?? '', address.phone),
    distanceKm: d.order.distanceKm,
    itemsCount: d.order.items.reduce((n, i) => n + i.quantity, 0),
    itemsSummary: d.order.items.map((i) => `${i.title} × ${i.quantity}`).join('، '),
    // Until the buyer pays online, the remaining amount is collected at the door.
    cashToCollect: (d.status === 'delivered' ? d.cashCollected : d.order.remainingPaidVia ? new Prisma.Decimal(0) : d.order.remainingAmount).toFixed(3),
    courierEarning: d.courierEarning.toFixed(3),
    courier: d.courier ? { id: d.courier.id, name: d.courier.name, phone: d.courier.phone } : d.externalDriverName ? { id: '', name: d.externalDriverName, phone: d.externalDriverPhone ?? '' } : null,
    company: d.company ? { id: d.company.id, name: d.company.name } : null,
    createdAt: d.createdAt.toISOString(),
    deliveredAt: d.deliveredAt?.toISOString() ?? null,
  };
}

/**
 * The task as the driver carrying it sees it. On a two-leg task the other end
 * of the driver's trip is the company's warehouse: the pickup driver never
 * meets the buyer (and collects no cash), the delivery driver never meets the seller.
 */
export function driverTask(d: FullDelivery): DeliveryTask {
  const task = taskDto(d);
  if (!d.stage || !d.company) return task;
  const warehouse: Place = { lat: 0, lng: 0, address: d.company.warehouseAddress ?? '', name: d.company.name, phone: d.company.contactPhone };
  return d.stage === 'pickup' ? { ...task, dropoff: warehouse, cashToCollect: '0.000' } : { ...task, pickup: warehouse };
}

@Injectable()
export class DeliveriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrdersService,
    private readonly dispatch: DispatchService,
    @Inject(ENV) private readonly env: Env,
    private readonly settings: SettingsService,
  ) {}

  private async profile(courier: User): Promise<CourierProfile> {
    const profile = await this.prisma.courierProfile.findUnique({ where: { userId: courier.id } });
    if (!profile) throw new ApiError(403, 'forbidden', 'This account has no courier profile');
    return profile;
  }

  /** Cash collected at the door and not yet handed to the platform. */
  private async cashInHand(courierId: string): Promise<Prisma.Decimal> {
    const sum = await this.prisma.delivery.aggregate({ where: { courierId, status: 'delivered', settledAt: null }, _sum: { cashCollected: true } });
    return sum._sum.cashCollected ?? new Prisma.Decimal(0);
  }

  // ---------- the courier app ----------

  async home(courier: User): Promise<CourierHome> {
    const profile = await this.profile(courier);
    const today = startOfToday();
    // Same-day tasks open to every courier on shift, minus the ones this courier passed on.
    const open = profile.isAvailable && courier.isActive
      ? await this.prisma.delivery.findMany({
          where: { broadcast: true, status: 'unassigned', NOT: { rejectedBy: { has: courier.id } } },
          include: taskInclude,
          orderBy: { createdAt: 'asc' },
        })
      : [];
    const [tasks, doneToday] = await Promise.all([
      this.prisma.delivery.findMany({
        where: { courierId: courier.id, OR: [{ status: { in: ['offered', 'accepted', 'picked_up', 'out_for_delivery'] } }, { status: 'delivered', deliveredAt: { gte: today } }] },
        include: taskInclude,
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.delivery.aggregate({ where: { courierId: courier.id, status: 'delivered', deliveredAt: { gte: today } }, _count: true, _sum: { courierEarning: true } }),
    ]);
    const rank: Record<string, number> = { offered: 0, accepted: 1, picked_up: 1, out_for_delivery: 1, delivered: 2 };
    return {
      courier: courierDto(courier, profile),
      summary: {
        deliveredToday: doneToday._count,
        earningsToday: (doneToday._sum.courierEarning ?? new Prisma.Decimal(0)).toFixed(3),
        cashInHand: (await this.cashInHand(courier.id)).toFixed(3),
      },
      // An open same-day task looks like any other offer to the courier.
      tasks: [...open.map((d) => ({ ...taskDto(d), status: 'offered' as const })), ...tasks.sort((a, b) => rank[a.status] - rank[b.status]).map(driverTask)],
    };
  }

  async setAvailable(courier: User, available: boolean): Promise<Courier> {
    await this.profile(courier);
    const profile = await this.prisma.courierProfile.update({ where: { userId: courier.id }, data: { isAvailable: available } });
    return courierDto(courier, profile);
  }

  /** The position is recorded only while the courier is on shift. */
  async setLocation(courier: User, lat: number, lng: number): Promise<void> {
    const updated = await this.prisma.courierProfile.updateMany({
      where: { userId: courier.id, isAvailable: true },
      data: { lastLat: lat, lastLng: lng, lastLocationAt: new Date() },
    });
    if (updated.count === 0) throw new ApiError(409, 'courier_unavailable', 'Go available to share your location');
  }

  private async load(id: string): Promise<FullDelivery> {
    return this.prisma.delivery.findUniqueOrThrow({ where: { id }, include: taskInclude });
  }

  /** A task that is this courier's, or 404 — other couriers' tasks do not exist for them. */
  private async mine(courier: User, id: string): Promise<Delivery> {
    const delivery = await this.prisma.delivery.findFirst({ where: { id, courierId: courier.id } });
    if (!delivery) throw notFound();
    return delivery;
  }

  /** An open same-day task this courier may take: on shift, and not one they passed on. */
  private async openFor(courier: User, id: string): Promise<boolean> {
    const profile = await this.profile(courier);
    // Open same-day tasks are for independent couriers; a company's drivers get theirs from their dispatcher.
    if (!profile.isAvailable || profile.companyId) return false;
    return (await this.prisma.delivery.count({ where: { id, broadcast: true, status: 'unassigned', NOT: { rejectedBy: { has: courier.id } } } })) > 0;
  }

  async accept(courier: User, id: string): Promise<DeliveryTask> {
    if (await this.openFor(courier, id)) {
      // First courier to accept takes it; everyone after finds it gone.
      const claimed = await this.prisma.delivery.updateMany({ where: { id, broadcast: true, status: 'unassigned' }, data: { status: 'accepted', courierId: courier.id } });
      if (claimed.count === 0) throw new ApiError(409, 'delivery_taken', 'Another courier took this task first');
      return taskDto(await this.load(id));
    }
    // A same-day task that another courier already took: say so, rather than "not found".
    const taken = await this.prisma.delivery.count({ where: { id, broadcast: true, status: { not: 'unassigned' }, courierId: { not: courier.id }, NOT: { rejectedBy: { has: courier.id } } } });
    if (taken > 0 && (await this.profile(courier)).isAvailable) throw new ApiError(409, 'delivery_taken', 'Another courier took this task first');
    await this.mine(courier, id);
    const moved = await this.prisma.delivery.updateMany({ where: { id, courierId: courier.id, status: 'offered' }, data: { status: 'accepted' } });
    if (moved.count === 0) throw wrongState();
    return driverTask(await this.load(id));
  }

  /** Turning a task down sends it on to the next courier (or back to the admin team). */
  async reject(courier: User, id: string): Promise<void> {
    if (await this.openFor(courier, id)) {
      // Passing on an open task only hides it from this courier.
      await this.prisma.delivery.updateMany({ where: { id, broadcast: true, status: 'unassigned' }, data: { rejectedBy: { push: courier.id } } });
      return;
    }
    const delivery = await this.mine(courier, id);
    const moved = await this.prisma.delivery.updateMany({
      where: { id, courierId: courier.id, status: 'offered' },
      // A delivery driver who says no leaves the goods where they are: at the warehouse.
      data: { status: delivery.stage === 'delivery' ? 'at_warehouse' : 'unassigned', courierId: null, rejectedBy: { push: courier.id } },
    });
    if (moved.count === 0) throw wrongState();
    await this.dispatch.dispatch(id);
  }

  private async step(courier: User, id: string, from: DeliveryStatus, to: 'picked_up' | 'out_for_delivery'): Promise<DeliveryTask> {
    const delivery = await this.mine(courier, id);
    // Two legs: the pickup driver stops at the warehouse, and the delivery
    // driver's "collected" (from the warehouse) is the start of the way to the buyer.
    if (delivery.stage === 'pickup' && to === 'out_for_delivery') throw wrongState();
    if (delivery.stage === 'delivery') {
      if (to !== 'picked_up') throw wrongState();
      to = 'out_for_delivery';
    }
    await this.prisma.$transaction(async (tx) => {
      const moved = await tx.delivery.updateMany({ where: { id, courierId: courier.id, status: from }, data: { status: to } });
      if (moved.count === 0) throw wrongState();
      await this.orders.deliveryStep(tx, delivery.orderId, to, courier.id);
    });
    return driverTask(await this.load(id));
  }

  pickedUp(courier: User, id: string) {
    return this.step(courier, id, 'accepted', 'picked_up');
  }

  onTheWay(courier: User, id: string) {
    return this.step(courier, id, 'picked_up', 'out_for_delivery');
  }

  /** Delivery needs both proofs: the code the buyer gives at the door, and a photo. */
  async deliver(courier: User, id: string, input: { code: string; proofUploadId: string }): Promise<DeliveryTask> {
    const delivery = await this.mine(courier, id);
    if (delivery.status !== 'out_for_delivery') throw wrongState();
    if (input.code.trim() !== delivery.confirmCode) throw new ApiError(400, 'delivery_code_invalid', 'The confirmation code is wrong');
    const proof = await this.prisma.upload.findFirst({ where: { id: input.proofUploadId, ownerId: courier.id, purpose: 'delivery_proof' } });
    if (!proof) throw new ApiError(400, 'upload_invalid', 'A delivery photo is required');

    await this.prisma.$transaction(async (tx) => {
      const moved = await tx.delivery.updateMany({ where: { id, courierId: courier.id, status: 'out_for_delivery' }, data: { status: 'delivered', deliveredAt: new Date(), proofUploadId: proof.id } });
      if (moved.count === 0) throw wrongState();
      // Whatever the buyer did not pay online was just collected in cash.
      const cash = await this.orders.deliveryStep(tx, delivery.orderId, 'delivered', courier.id);
      await tx.delivery.update({ where: { id }, data: { cashCollected: cash } });
    });
    return driverTask(await this.load(id));
  }

  // ---------- the buyer ----------

  /** What the buyer may know: the courier, the code to give them, and their position while on the way. */
  async forBuyer(user: User, orderId: string): Promise<OrderDelivery | null> {
    const delivery = await this.prisma.delivery.findFirst({
      where: { orderId, order: { buyerId: user.id } },
      include: { courier: { include: { courierProfile: true } } },
    });
    if (!delivery) return null;
    const profile = delivery.courier?.courierProfile;
    const assigned = ['accepted', 'picked_up', 'out_for_delivery', 'delivered'].includes(delivery.status) && delivery.courier && profile;
    return {
      status: delivery.status,
      confirmCode: delivery.confirmCode,
      courier: assigned
        ? { name: delivery.courier!.name, phone: delivery.courier!.phone, vehicleType: profile.vehicleType, vehiclePlate: profile.vehiclePlate }
        : delivery.externalDriverName && delivery.status !== 'unassigned'
          ? { name: delivery.externalDriverName, phone: delivery.externalDriverPhone ?? '', vehicleType: '', vehiclePlate: '' }
          : null,
      location:
        delivery.status === 'out_for_delivery' && profile && profile.lastLat !== null && profile.lastLng !== null && profile.lastLocationAt
          ? { lat: profile.lastLat, lng: profile.lastLng, at: profile.lastLocationAt.toISOString() }
          : null,
    };
  }

  // ---------- the admin team ----------

  private async adminCourier(user: User & { courierProfile: CourierProfile | null }): Promise<AdminCourier> {
    const profile = user.courierProfile!;
    const uploads = await this.prisma.upload.findMany({ where: { id: { in: [profile.idDocumentId, profile.licenseDocumentId] } } });
    const ref = (id: string): UploadRef => {
      const u = uploads.find((x) => x.id === id);
      return { id, mimeType: u?.mimeType ?? '', sizeBytes: u?.sizeBytes ?? 0 };
    };
    return {
      ...courierDto(user, profile),
      idDocument: ref(profile.idDocumentId),
      licenseDocument: ref(profile.licenseDocumentId),
      activeTasks: await this.prisma.delivery.count({ where: { courierId: user.id, status: { in: ['accepted', 'picked_up', 'out_for_delivery'] } } }),
      cashInHand: (await this.cashInHand(user.id)).toFixed(3),
    };
  }

  async listCouriers(companyId?: string): Promise<AdminCourier[]> {
    const users = await this.prisma.user.findMany({ where: { role: 'courier', courierProfile: companyId ? { companyId } : { isNot: null } }, include: { courierProfile: true }, orderBy: { createdAt: 'desc' } });
    return Promise.all(users.map((u) => this.adminCourier(u)));
  }

  /** Courier accounts are opened by the admin team only, after checking the ID and the vehicle licence. */
  async createCourier(admin: User, input: CourierInput, company?: { id: string; name: string }): Promise<AdminCourier> {
    const phone = normalizePhone(input.phone, await this.settings.phoneRegion());
    if (!phone) throw new ApiError(400, 'phone_invalid', 'Invalid phone number');
    if (input.idDocumentId === input.licenseDocumentId) throw new ApiError(400, 'upload_invalid', 'The two documents must be different files');
    const documents = await this.prisma.upload.count({ where: { id: { in: [input.idDocumentId, input.licenseDocumentId] }, ownerId: admin.id, purpose: 'seller_document' } });
    if (documents !== 2) throw new ApiError(400, 'upload_invalid', 'Both the ID and the vehicle licence are required');

    const existing = await this.prisma.user.findUnique({ where: { phone }, include: { courierProfile: true } });
    // A phone that already buys or sells on the platform cannot double as a courier account.
    if (existing) throw new ApiError(409, 'courier_invalid', 'This phone number already has an account');

    const user = await this.prisma.user.create({
      data: {
        phone,
        name: input.name,
        role: 'courier',
        // A driver added by a company's dispatcher waits for the admin team to switch the account on.
        isActive: !company,
        courierProfile: {
          create: {
            companyName: company?.name ?? (input.companyName?.trim() || null),
            companyId: company?.id,
            driverKind: company ? (input.driverKind ?? 'both') : 'both',
            vehicleType: input.vehicleType,
            vehiclePlate: input.vehiclePlate,
            idDocumentId: input.idDocumentId,
            licenseDocumentId: input.licenseDocumentId,
          },
        },
      },
      include: { courierProfile: true },
    });
    return this.adminCourier(user);
  }

  /** Records that the courier handed over the cash collected so far. */
  async settle(courierId: string): Promise<AdminCourier> {
    const user = await this.prisma.user.findFirst({ where: { id: courierId, role: 'courier' }, include: { courierProfile: true } });
    if (!user?.courierProfile) throw new ApiError(404, 'not_found', 'Courier not found');
    await this.prisma.delivery.updateMany({ where: { courierId, status: 'delivered', settledAt: null }, data: { settledAt: new Date() } });
    return this.adminCourier(user);
  }

  async listDeliveries(status?: DeliveryStatus | 'open', companyId?: string): Promise<DeliveryTask[]> {
    const rows = await this.prisma.delivery.findMany({
      where: { ...(companyId ? { companyId } : {}), ...(!status ? {} : status === 'open' ? { status: { in: OPEN } } : { status }) },
      include: taskInclude,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map(taskDto);
  }

  /** Manual assignment: the admin team offers the task to a courier of their choice. */
  async assign(deliveryId: string, courierId: string): Promise<DeliveryTask> {
    const delivery = await this.prisma.delivery.findUnique({ where: { id: deliveryId } });
    if (!delivery) throw notFound();
    if (delivery.stage) {
      const profile = await this.prisma.courierProfile.findUnique({ where: { userId: courierId } });
      if (profile?.companyId !== delivery.companyId) {
        // Taking a company's task for someone else: possible only before its driver collected the goods,
        // and from then on it is an ordinary one-driver task.
        if (delivery.status === 'at_warehouse' || delivery.stage === 'delivery') throw wrongState();
        await this.dispatch.offer(delivery, courierId);
        await this.prisma.delivery.update({ where: { id: deliveryId }, data: { stage: null, companyId: null } });
        return taskDto(await this.load(deliveryId));
      }
    }
    await this.dispatch.offer(delivery, courierId);
    return taskDto(await this.load(deliveryId));
  }
}
