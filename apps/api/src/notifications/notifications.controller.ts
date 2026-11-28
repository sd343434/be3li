import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { IsIn, IsOptional, IsString, Length } from 'class-validator';
import type { User } from '@prisma/client';
import type { AppNotification, NotificationList } from '@be3li/shared';
import { CurrentUser } from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';

class DeviceDto {
  @IsString() @Length(20, 4096)
  token!: string;

  @IsIn(['ios', 'android'])
  platform!: 'ios' | 'android';

  @IsOptional() @IsIn(['ar', 'en'])
  locale?: 'ar' | 'en';
}

class RemoveDeviceDto {
  @IsString() @Length(20, 4096)
  token!: string;
}

/** Phones that receive push notifications. A phone belongs to whoever signed in on it last. */
@Controller('devices')
export class DevicesController {
  constructor(private readonly prisma: PrismaService) {}

  @Post()
  @HttpCode(204)
  async register(@CurrentUser() user: User, @Body() dto: DeviceDto): Promise<void> {
    const data = { userId: user.id, platform: dto.platform, locale: dto.locale ?? 'ar' };
    await this.prisma.deviceToken.upsert({ where: { token: dto.token }, create: { token: dto.token, ...data }, update: data });
  }

  /** On sign-out: this phone stops receiving the account's notifications. */
  @Post('remove')
  @HttpCode(204)
  async remove(@CurrentUser() user: User, @Body() dto: RemoveDeviceDto): Promise<void> {
    await this.prisma.deviceToken.deleteMany({ where: { token: dto.token, userId: user.id } });
  }
}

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
