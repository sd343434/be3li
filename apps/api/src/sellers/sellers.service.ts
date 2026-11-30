import { Inject, Injectable } from '@nestjs/common';
import { SettingsService } from '../settings/settings.service';
import { Prisma, type SellerApplication as DbApplication, type Upload, type User } from '@prisma/client';
import type {
  AdminSellerApplication,
  ApplicationStatus,
  SellerApplication,
  SellerApplicationInput,
  UploadRef,
} from '@be3li/shared';
import { ApiError } from '../common/api-error';
import { normalizePhone } from '../common/phone';
import { ENV, type Env } from '../config/env';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { toUserDto } from '../users/user.dto';

const PAGE_SIZE = 25;

@Injectable()
export class SellersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    @Inject(ENV) private readonly env: Env,
    private readonly settings: SettingsService,
  ) {}

  private async toDto(app: DbApplication): Promise<SellerApplication> {
    const ids = [app.idDocumentId, app.commercialRegisterId].filter((x): x is string => !!x);
    const uploads = await this.prisma.upload.findMany({ where: { id: { in: ids } } });
    const ref = (id: string | null): UploadRef | null => {
      const u = uploads.find((x: Upload) => x.id === id);
      return u ? { id: u.id, mimeType: u.mimeType, sizeBytes: u.sizeBytes } : null;
    };
    const idDocument = ref(app.idDocumentId);
    if (!idDocument) throw new ApiError(500, 'internal_error', 'Application document is missing');
    return {
      id: app.id,
      status: app.status,
      businessName: app.businessName,
      contactPhone: app.contactPhone,
      governorate: app.governorate,
      city: app.city,
      address: app.address,
      activityType: app.activityType,
      idDocument,
      commercialRegister: ref(app.commercialRegisterId),
      pickupLat: app.pickupLat,
      pickupLng: app.pickupLng,
      pickupAddress: app.pickupAddress,
      rejectReason: app.rejectReason,
      reviewedAt: app.reviewedAt?.toISOString() ?? null,
      createdAt: app.createdAt.toISOString(),
    };
  }

  private async toAdminDto(app: DbApplication & { user: User }): Promise<AdminSellerApplication> {
    const previousApplications = await this.prisma.sellerApplication.count({
      where: { userId: app.userId, createdAt: { lt: app.createdAt } },
    });
    return { ...(await this.toDto(app)), user: toUserDto(app.user), previousApplications };
  }

  async latestFor(userId: string): Promise<SellerApplication | null> {
    const app = await this.prisma.sellerApplication.findFirst({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
    return app ? this.toDto(app) : null;
  }

  /** A buyer applies, or re-applies after a rejection. */
  async apply(user: User, input: SellerApplicationInput): Promise<SellerApplication> {
    if (user.role !== 'buyer' || !['none', 'rejected'].includes(user.sellerStatus)) {
      throw new ApiError(409, 'application_not_allowed', 'You cannot apply in your current state');
    }

    await this.settings.assertRegion(input.governorate);
    const contactPhone = normalizePhone(input.contactPhone, await this.settings.phoneRegion());
    if (!contactPhone) throw new ApiError(400, 'phone_invalid', 'Invalid contact phone number');

    // Documents must be files this user uploaded, and two different files.
    const documentIds = [input.idDocumentId, input.commercialRegisterId].filter((x): x is string => !!x);
    if (new Set(documentIds).size !== documentIds.length) {
      throw new ApiError(400, 'upload_invalid', 'The two documents must be different files');
    }
    const owned = await this.prisma.upload.count({
      where: { id: { in: documentIds }, ownerId: user.id, purpose: 'seller_document' },
    });
    if (owned !== documentIds.length) throw new ApiError(400, 'upload_invalid', 'Unknown document');

    try {
      const app = await this.prisma.$transaction(async (tx) => {
        // Re-check under the transaction so two submissions cannot both pass.
        const moved = await tx.user.updateMany({
          where: { id: user.id, role: 'buyer', sellerStatus: { in: ['none', 'rejected'] } },
          data: { sellerStatus: 'pending' },
        });
        if (moved.count === 0) {
          throw new ApiError(409, 'application_not_allowed', 'You cannot apply in your current state');
        }
        const created = await tx.sellerApplication.create({
          data: {
            userId: user.id,
            businessName: input.businessName,
            contactPhone,
            governorate: input.governorate,
            city: input.city,
            address: input.address,
            activityType: input.activityType,
            idDocumentId: input.idDocumentId,
            commercialRegisterId: input.commercialRegisterId ?? null,
            pickupLat: input.pickupLat,
            pickupLng: input.pickupLng,
            pickupAddress: input.pickupAddress,
          },
        });
        await this.notifications.notify(user.id, 'seller_application_received', {}, tx);
        return created;
      });
      return this.toDto(app);
    } catch (e) {
      // The database also allows only one pending application per user.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ApiError(409, 'application_not_allowed', 'You already have an application under review');
      }
      throw e;
    }
  }

  async list(status: ApplicationStatus, page: number) {
    const where = { status };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.sellerApplication.findMany({
        where,
        include: { user: true },
        // Oldest pending first: first come, first reviewed.
        orderBy: { createdAt: status === 'pending' ? 'asc' : 'desc' },
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
      this.prisma.sellerApplication.count({ where }),
    ]);
    return { items: await Promise.all(rows.map((r) => this.toAdminDto(r))), total };
  }

  async get(id: string): Promise<AdminSellerApplication> {
    const app = await this.prisma.sellerApplication.findUnique({ where: { id }, include: { user: true } });
    if (!app) throw new ApiError(404, 'not_found', 'Application not found');
    return this.toAdminDto(app);
  }

  /** Approves or rejects a pending application. A decision is made only once. */
  async review(
    id: string,
    reviewer: User,
    decision: { approve: true } | { approve: false; reason: string },
  ): Promise<AdminSellerApplication> {
    await this.prisma.$transaction(async (tx) => {
      const status = decision.approve ? 'approved' : 'rejected';
      const reason = decision.approve ? null : decision.reason;
      const claimed = await tx.sellerApplication.updateMany({
        where: { id, status: 'pending' },
        data: { status, reviewerId: reviewer.id, rejectReason: reason, reviewedAt: new Date() },
      });
      if (claimed.count === 0) {
        const exists = await tx.sellerApplication.count({ where: { id } });
        throw exists
          ? new ApiError(409, 'application_already_reviewed', 'This application was already reviewed')
          : new ApiError(404, 'not_found', 'Application not found');
      }
      const app = await tx.sellerApplication.findUniqueOrThrow({ where: { id } });
      await tx.user.update({
        where: { id: app.userId },
        data: decision.approve
          ? { role: 'seller', sellerStatus: 'approved', businessName: app.businessName }
          : { sellerStatus: 'rejected' },
      });
      await this.notifications.notify(
        app.userId,
        decision.approve ? 'seller_approved' : 'seller_rejected',
        reason ? { reason } : {},
        tx,
      );
    });
    return this.get(id);
  }

  /** Suspends an approved seller, or lifts the suspension. */
  async setSuspended(userId: string, suspended: boolean, reason?: string) {
    const from = suspended ? 'approved' : 'suspended';
    const to = suspended ? 'suspended' : 'approved';
    return this.prisma.$transaction(async (tx) => {
      const moved = await tx.user.updateMany({
        where: { id: userId, role: 'seller', sellerStatus: from },
        data: { sellerStatus: to },
      });
      if (moved.count === 0) {
        const exists = await tx.user.count({ where: { id: userId } });
        throw exists
          ? new ApiError(409, 'seller_state_invalid', `Only a seller who is ${from} can be changed`)
          : new ApiError(404, 'not_found', 'User not found');
      }
      await this.notifications.notify(
        userId,
        suspended ? 'seller_suspended' : 'seller_reinstated',
        reason ? { reason } : {},
        tx,
      );
      return toUserDto(await tx.user.findUniqueOrThrow({ where: { id: userId } }));
    });
  }

  /** Sets a seller's own commission rate, or clears it so the general rate applies. New orders only. */
  async setCommission(userId: string, percent: number | null) {
    const updated = await this.prisma.user.updateMany({ where: { id: userId, role: 'seller' }, data: { commissionPercent: percent } });
    if (updated.count === 0) throw new ApiError(404, 'not_found', 'Seller not found');
    return toUserDto(await this.prisma.user.findUniqueOrThrow({ where: { id: userId } }));
  }
}
