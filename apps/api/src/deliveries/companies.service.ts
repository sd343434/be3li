import { Inject, Injectable } from '@nestjs/common';
import { SettingsService } from '../settings/settings.service';
import { Prisma, type DeliveryCompany, type User } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import type { AdminCourier, CourierInput, DriverKind, DeliveryCompanyDto, DeliveryCompanyInput, DeliveryStatus, DeliveryTask, PartnerDelivery, PartnerStatus } from '@be3li/shared';
import { ApiError } from '../common/api-error';
import { normalizePhone } from '../common/phone';
import { ENV, type Env } from '../config/env';
import { OrdersService } from '../orders/orders.service';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { DeliveriesService, taskDto, taskInclude } from './deliveries.service';
import { DispatchService } from './dispatch.service';

const invalid = (message: string) => new ApiError(400, 'company_invalid', message);
const notFound = () => new ApiError(404, 'not_found', 'Not found');
const wrongState = () => new ApiError(409, 'delivery_state_invalid', 'The task is not in a state that allows this');
const zero = new Prisma.Decimal(0);
const hashKey = (key: string) => createHash('sha256').update(key).digest('hex');

/**
 * Contracted delivery companies. One kind puts its drivers on the be3li courier
 * app and has a dispatcher who hands tasks to them; the other runs its own
 * system and moves tasks along through the partner API.
 */
@Injectable()
export class CompaniesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly deliveries: DeliveriesService,
    private readonly dispatch: DispatchService,
    private readonly orders: OrdersService,
    private readonly notifications: NotificationsService,
    @Inject(ENV) private readonly env: Env,
    private readonly settings: SettingsService,
  ) {}

  // ---------- the admin team ----------

  private async dto(c: DeliveryCompany): Promise<DeliveryCompanyDto> {
    const delivered = { companyId: c.id, status: 'delivered' as const };
    const [drivers, open, done, due, cash, dispatchers] = await Promise.all([
      this.prisma.courierProfile.count({ where: { companyId: c.id } }),
      this.prisma.delivery.count({ where: { companyId: c.id, status: { in: ['unassigned', 'offered', 'accepted', 'picked_up', 'at_warehouse', 'out_for_delivery'] } } }),
      this.prisma.delivery.count({ where: delivered }),
      // What be3li owes the company for deliveries not yet settled, and the cash its drivers hold for be3li.
      this.prisma.delivery.aggregate({ where: { ...delivered, settledAt: null }, _sum: { courierEarning: true } }),
      this.prisma.delivery.aggregate({ where: { ...delivered, settledAt: null }, _sum: { cashCollected: true } }),
      this.prisma.user.findMany({ where: { dispatchCompanyId: c.id, role: 'dispatcher' }, orderBy: { createdAt: 'asc' } }),
    ]);
    return {
      id: c.id,
      name: c.name,
      contactPhone: c.contactPhone,
      mode: c.mode as DeliveryCompanyDto['mode'],
      governorates: c.governorates,
      autoAssign: c.autoAssign,
      autoSameDay: c.autoSameDay,
      isActive: c.isActive,
      webhookUrl: c.webhookUrl,
      warehouseAddress: c.warehouseAddress,
      hasApiKey: !!c.apiKeyHash,
      dispatcherPhone: dispatchers[0]?.phone ?? null,
      dispatchers: dispatchers.map((d) => ({ id: d.id, name: d.name, phone: d.phone })),
      drivers,
      openTasks: open,
      delivered: done,
      earningsDue: (due._sum.courierEarning ?? zero).toFixed(3),
      cashInHand: (cash._sum.cashCollected ?? zero).toFixed(3),
    };
  }

  private async check(input: Partial<DeliveryCompanyInput>) {
    const name = (input.name ?? '').trim();
    if (name.length < 2) throw invalid('The company needs a name');
    if (input.mode !== 'app' && input.mode !== 'api') throw invalid('Choose how the company works');
    const governorates = [...new Set(input.governorates ?? [])];
    const known = (await this.settings.all()).regions.map((r) => r.id);
    if (governorates.some((g) => !known.includes(g))) throw invalid('Unknown governorate');
    let webhookUrl: string | null = null;
    if (input.webhookUrl?.trim()) {
      try {
        const url = new URL(input.webhookUrl.trim());
        if (url.protocol !== 'https:') throw new Error('not https');
        webhookUrl = url.toString();
      } catch {
        throw invalid('The webhook must be an https address');
      }
    }
    // Taking orders automatically only makes sense for the governorates the company covers.
    return { name, mode: input.mode, governorates, autoAssign: !!input.autoAssign && governorates.length > 0, autoSameDay: !!input.autoSameDay && governorates.length > 0, webhookUrl };
  }

  async list(): Promise<DeliveryCompanyDto[]> {
    const rows = await this.prisma.deliveryCompany.findMany({ orderBy: { createdAt: 'desc' } });
    return Promise.all(rows.map((c) => this.dto(c)));
  }

  /** Opens the company and the account of its dispatcher. A company on its own system also gets an API key, shown once. */
  async create(input: DeliveryCompanyInput): Promise<DeliveryCompanyDto & { apiKey?: string }> {
    const data = await this.check(input);
    const contactPhone = normalizePhone(input.contactPhone ?? '', await this.settings.phoneRegion());
    const dispatcherPhone = normalizePhone(input.dispatcherPhone ?? '', await this.settings.phoneRegion());
    if (!contactPhone || !dispatcherPhone) throw new ApiError(400, 'phone_invalid', 'Invalid phone number');
    if (await this.prisma.user.findUnique({ where: { phone: dispatcherPhone } })) throw new ApiError(409, 'company_invalid', 'The dispatcher phone already has an account');
    const apiKey = data.mode === 'api' ? `be3li_${randomBytes(24).toString('hex')}` : undefined;
    const company = await this.prisma.deliveryCompany.create({
      data: {
        ...data,
        contactPhone,
        apiKeyHash: apiKey ? hashKey(apiKey) : null,
        webhookSecret: data.mode === 'api' ? randomBytes(24).toString('hex') : null,
        dispatchers: { create: { phone: dispatcherPhone, name: `${data.name}`, role: 'dispatcher' } },
      },
    });
    return { ...(await this.dto(company)), apiKey };
  }

  async update(id: string, input: Partial<DeliveryCompanyInput> & { isActive?: boolean }): Promise<DeliveryCompanyDto> {
    const current = await this.prisma.deliveryCompany.findUnique({ where: { id } });
    if (!current) throw notFound();
    // Only what was actually sent replaces what is stored.
    const sent = Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined));
    const data = await this.check({ name: current.name, governorates: current.governorates, autoAssign: current.autoAssign, autoSameDay: current.autoSameDay, webhookUrl: current.webhookUrl ?? undefined, ...sent, mode: current.mode as 'app' | 'api' });
    // How a company works is fixed when it is opened.
    let contactPhone = current.contactPhone;
    if (input.contactPhone !== undefined) {
      const phone = normalizePhone(input.contactPhone, await this.settings.phoneRegion());
      if (!phone) throw new ApiError(400, 'phone_invalid', 'Invalid phone number');
      contactPhone = phone;
    }
    return this.dto(await this.prisma.deliveryCompany.update({ where: { id }, data: { ...data, contactPhone, mode: current.mode, isActive: input.isActive ?? current.isActive, ...(input.warehouseAddress !== undefined ? { warehouseAddress: input.warehouseAddress.trim() || null } : {}) } }));
  }

  /**
   * Gives one more person at the company an account for the panel. Changing
   * the dispatcher's number is this, followed by removing the old one.
   */
  async addDispatcher(id: string, input: { phone: string; name?: string }): Promise<DeliveryCompanyDto> {
    const company = await this.prisma.deliveryCompany.findUnique({ where: { id } });
    if (!company) throw notFound();
    const phone = normalizePhone(input.phone ?? '', await this.settings.phoneRegion());
    if (!phone) throw new ApiError(400, 'phone_invalid', 'Invalid phone number');
    const name = input.name?.trim() || company.name;
    const existing = await this.prisma.user.findUnique({ where: { phone } });
    if (!existing) {
      await this.prisma.user.create({ data: { phone, name, role: 'dispatcher', dispatchCompanyId: id } });
    } else if (existing.role === 'dispatcher' && !existing.dispatchCompanyId) {
      // Someone who was a dispatcher before and was removed: the same account comes back.
      await this.prisma.user.update({ where: { id: existing.id }, data: { dispatchCompanyId: id, isActive: true, name } });
    } else {
      // A buyer, seller, courier, or another company's dispatcher keeps that account.
      throw new ApiError(409, 'company_invalid', 'This phone number already has an account');
    }
    return this.dto(company);
  }

  /** Takes a dispatcher off the company: the account stops working at once. The last one cannot be removed. */
  async removeDispatcher(id: string, userId: string): Promise<DeliveryCompanyDto> {
    const company = await this.prisma.deliveryCompany.findUnique({ where: { id } });
    if (!company) throw notFound();
    await this.prisma.$transaction(async (tx) => {
      const mine = await tx.user.findMany({ where: { dispatchCompanyId: id, role: 'dispatcher' }, select: { id: true } });
      if (!mine.some((d) => d.id === userId)) throw notFound();
      if (mine.length === 1) throw new ApiError(409, 'company_invalid', 'A company needs at least one dispatcher');
      await tx.user.update({ where: { id: userId }, data: { dispatchCompanyId: null, isActive: false } });
      await tx.session.deleteMany({ where: { userId } });
    });
    return this.dto(company);
  }

  /** A new key replaces the old one at once. It is shown this one time. */
  async rotateKey(id: string): Promise<{ apiKey: string }> {
    const company = await this.prisma.deliveryCompany.findUnique({ where: { id } });
    if (!company || company.mode !== 'api') throw notFound();
    const apiKey = `be3li_${randomBytes(24).toString('hex')}`;
    await this.prisma.deliveryCompany.update({ where: { id }, data: { apiKeyHash: hashKey(apiKey) } });
    return { apiKey };
  }

  /** The admin team hands a task to a company. */
  async assign(deliveryId: string, companyId: string): Promise<DeliveryTask> {
    await this.dispatch.handToCompany(deliveryId, companyId);
    return taskDto(await this.prisma.delivery.findUniqueOrThrow({ where: { id: deliveryId }, include: taskInclude }));
  }

  /** Accounts squared with the company: everything delivered so far is marked settled, for all its drivers. */
  async settle(id: string): Promise<DeliveryCompanyDto> {
    const company = await this.prisma.deliveryCompany.findUnique({ where: { id } });
    if (!company) throw notFound();
    await this.prisma.delivery.updateMany({ where: { companyId: id, status: 'delivered', settledAt: null }, data: { settledAt: new Date() } });
    return this.dto(company);
  }

  // ---------- the company's dispatcher ----------

  private async companyOf(dispatcher: User): Promise<DeliveryCompany> {
    const company = dispatcher.dispatchCompanyId ? await this.prisma.deliveryCompany.findUnique({ where: { id: dispatcher.dispatchCompanyId } }) : null;
    if (!company || !company.isActive) throw new ApiError(403, 'forbidden', 'This account is not linked to an active delivery company');
    return company;
  }

  async mine(dispatcher: User): Promise<DeliveryCompanyDto> {
    return this.dto(await this.companyOf(dispatcher));
  }

  async myDeliveries(dispatcher: User, status?: DeliveryStatus | 'open'): Promise<DeliveryTask[]> {
    return this.deliveries.listDeliveries(status, (await this.companyOf(dispatcher)).id);
  }

  async myCouriers(dispatcher: User): Promise<AdminCourier[]> {
    return this.deliveries.listCouriers((await this.companyOf(dispatcher)).id);
  }

  /** The dispatcher proposes a driver with their papers; the admin team switches the account on. */
  async addCourier(dispatcher: User, input: CourierInput): Promise<AdminCourier> {
    const company = await this.companyOf(dispatcher);
    if (company.mode !== 'app') throw invalid('This company runs its own drivers');
    return this.deliveries.createCourier(dispatcher, input, { id: company.id, name: company.name });
  }

  /** Gives one of the company's tasks to one of the company's own drivers. */
  async assignToCourier(dispatcher: User, deliveryId: string, courierId: string): Promise<DeliveryTask> {
    const company = await this.companyOf(dispatcher);
    const delivery = await this.prisma.delivery.findFirst({ where: { id: deliveryId, companyId: company.id } });
    if (!delivery) throw notFound();
    const driver = await this.prisma.courierProfile.findFirst({ where: { userId: courierId, companyId: company.id } });
    if (!driver) throw new ApiError(400, 'courier_invalid', 'Choose one of your own drivers');
    // On a two-leg task the driver must be one who does this leg.
    if (delivery.stage && driver.driverKind !== 'both' && driver.driverKind !== delivery.stage) {
      throw new ApiError(400, 'driver_kind_mismatch', delivery.stage === 'pickup' ? 'Choose a pickup driver' : 'Choose a delivery driver');
    }
    await this.dispatch.offer(delivery, courierId);
    return taskDto(await this.prisma.delivery.findUniqueOrThrow({ where: { id: deliveryId }, include: taskInclude }));
  }

  /**
   * The dispatcher confirms the pickup driver brought the goods to the
   * warehouse. The pickup leg ends here; the task waits for a delivery driver.
   */
  async receiveAtWarehouse(dispatcher: User, deliveryId: string): Promise<DeliveryTask> {
    const company = await this.companyOf(dispatcher);
    const delivery = await this.prisma.delivery.findFirst({ where: { id: deliveryId, companyId: company.id }, include: { order: true } });
    if (!delivery) throw notFound();
    await this.prisma.$transaction(async (tx) => {
      const moved = await tx.delivery.updateMany({
        where: { id: deliveryId, companyId: company.id, stage: 'pickup', status: 'picked_up' },
        data: { status: 'at_warehouse', stage: 'delivery', pickupCourierId: delivery.courierId, courierId: null, warehouseAt: new Date(), rejectedBy: [] },
      });
      if (moved.count === 0) throw wrongState();
      await this.notifications.notify(delivery.order.buyerId, 'order_at_warehouse', { number: delivery.order.number, orderId: delivery.orderId }, tx);
    });
    return taskDto(await this.prisma.delivery.findUniqueOrThrow({ where: { id: deliveryId }, include: taskInclude }));
  }

  async setDriverKind(dispatcher: User, courierId: string, driverKind: DriverKind): Promise<AdminCourier> {
    const company = await this.companyOf(dispatcher);
    const changed = await this.prisma.courierProfile.updateMany({ where: { userId: courierId, companyId: company.id }, data: { driverKind } });
    if (changed.count === 0) throw notFound();
    return (await this.deliveries.listCouriers(company.id)).find((c) => c.id === courierId)!;
  }

  async setWarehouse(dispatcher: User, warehouseAddress: string): Promise<DeliveryCompanyDto> {
    const company = await this.companyOf(dispatcher);
    return this.dto(await this.prisma.deliveryCompany.update({ where: { id: company.id }, data: { warehouseAddress: warehouseAddress.trim() || null } }));
  }

  // ---------- partner API (a company on its own system) ----------

  async byApiKey(key: string | undefined): Promise<DeliveryCompany> {
    const company = key ? await this.prisma.deliveryCompany.findUnique({ where: { apiKeyHash: hashKey(key) } }) : null;
    if (!company || !company.isActive || company.mode !== 'api') throw new ApiError(401, 'unauthorized', 'Invalid API key');
    return company;
  }

  private partnerDto(task: DeliveryTask): PartnerDelivery {
    const { courier: _courier, company: _company, ...rest } = task;
    return rest;
  }

  async partnerList(company: DeliveryCompany, status?: DeliveryStatus | 'open'): Promise<PartnerDelivery[]> {
    return (await this.deliveries.listDeliveries(status ?? 'open', company.id)).map((t) => this.partnerDto(t));
  }

  /**
   * The partner's system moves a task along: accepted → picked_up →
   * out_for_delivery → delivered, or rejected (back to be3li). Delivery needs
   * the code the buyer gives at the door, exactly as with be3li's own couriers.
   */
  async partnerStatus(company: DeliveryCompany, id: string, input: { status: PartnerStatus; code?: string; driverName?: string; driverPhone?: string }): Promise<PartnerDelivery> {
    const delivery = await this.prisma.delivery.findFirst({ where: { id, companyId: company.id } });
    if (!delivery) throw notFound();
    // Order events need someone to be recorded as the actor: the company's own account.
    const actor = await this.prisma.user.findFirst({ where: { dispatchCompanyId: company.id, role: 'dispatcher' }, orderBy: { createdAt: 'asc' } });
    if (!actor) throw new ApiError(403, 'forbidden', 'The company has no account');
    const driver = { ...(input.driverName ? { externalDriverName: input.driverName.trim().slice(0, 60) } : {}), ...(input.driverPhone ? { externalDriverPhone: input.driverPhone.trim().slice(0, 20) } : {}) };
    const move = (from: DeliveryStatus[], data: Prisma.DeliveryUpdateManyMutationInput) =>
      this.prisma.delivery.updateMany({ where: { id, companyId: company.id, status: { in: from } }, data: { ...data, ...driver } });

    if (input.status === 'accepted') {
      if ((await move(['unassigned', 'offered'], { status: 'accepted' })).count === 0) throw wrongState();
    } else if (input.status === 'rejected') {
      // Back to be3li, to give to someone else.
      const back = await this.prisma.delivery.updateMany({ where: { id, companyId: company.id, status: { in: ['unassigned', 'offered', 'accepted'] } }, data: { status: 'unassigned', companyId: null, externalDriverName: null, externalDriverPhone: null } });
      if (back.count === 0) throw wrongState();
    } else if (input.status === 'picked_up' || input.status === 'out_for_delivery') {
      const from: DeliveryStatus = input.status === 'picked_up' ? 'accepted' : 'picked_up';
      await this.prisma.$transaction(async (tx) => {
        const moved = await tx.delivery.updateMany({ where: { id, companyId: company.id, status: from }, data: { status: input.status as DeliveryStatus, ...driver } });
        if (moved.count === 0) throw wrongState();
        await this.orders.deliveryStep(tx, delivery.orderId, input.status as 'picked_up' | 'out_for_delivery', actor.id);
      });
    } else if (input.status === 'delivered') {
      if (delivery.status !== 'out_for_delivery') throw wrongState();
      if ((input.code ?? '').trim() !== delivery.confirmCode) throw new ApiError(400, 'delivery_code_invalid', 'The confirmation code is wrong');
      await this.prisma.$transaction(async (tx) => {
        const moved = await tx.delivery.updateMany({ where: { id, companyId: company.id, status: 'out_for_delivery' }, data: { status: 'delivered', deliveredAt: new Date(), ...driver } });
        if (moved.count === 0) throw wrongState();
        const cash = await this.orders.deliveryStep(tx, delivery.orderId, 'delivered', actor.id);
        await tx.delivery.update({ where: { id }, data: { cashCollected: cash } });
      });
    } else {
      throw invalid('Unknown status');
    }
    return this.partnerDto(taskDto(await this.prisma.delivery.findUniqueOrThrow({ where: { id }, include: taskInclude })));
  }
}
