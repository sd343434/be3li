import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import type { User } from '@prisma/client';
import type { AppNotification, NotificationList } from '@be3li/shared';
import { CurrentUser } from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@CurrentUser() user: User): Promise<NotificationList> {
    const [rows, unread] = await this.prisma.$transaction([
      this.prisma.notification.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.prisma.notification.count({ where: { userId: user.id, readAt: null } }),
    ]);
    return {
      unread,
      items: rows.map((n) => ({
        id: n.id,
        type: n.type as AppNotification['type'],
        data: n.data as AppNotification['data'],
        readAt: n.readAt?.toISOString() ?? null,
        createdAt: n.createdAt.toISOString(),
      })),
    };
  }

  @Post('read-all')
  @HttpCode(204)
  async readAll(@CurrentUser() user: User): Promise<void> {
    await this.prisma.notification.updateMany({
      where: { userId: user.id, readAt: null },
      data: { readAt: new Date() },
    });
  }
}
