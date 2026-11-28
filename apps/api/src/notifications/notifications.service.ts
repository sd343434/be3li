import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { NotificationType } from '@be3li/shared';
import { PrismaService } from '../prisma/prisma.service';
import { PUSH_PROVIDER, type PushProvider } from './push.provider';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger('Notifications');

  constructor(
    private readonly prisma: PrismaService,
    @Inject(PUSH_PROVIDER) private readonly push: PushProvider,
  ) {}

  /**
   * Records an in-app notification (inside the caller's transaction when one is
   * given, so it is saved together with the change it announces) and pushes it.
   */
  async notify(
    userId: string,
    type: NotificationType,
    data: { reason?: string; title?: string; number?: number; status?: string; orderId?: string; auctionId?: string; chatId?: string } = {},
    tx: Prisma.TransactionClient = this.prisma,
  ): Promise<void> {
    await tx.notification.create({ data: { userId, type, data } });
    // A failed push must never undo the change itself.
    void this.push.send(userId, type, data).catch((e) => this.logger.warn(`Push failed: ${e}`));
  }
}
