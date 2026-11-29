import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query } from '@nestjs/common';
import type { Prisma, User } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { CurrentUser, DemoLocked, Roles } from '../auth/decorators';
import { ApiError } from '../common/api-error';
import { PrismaService } from '../prisma/prisma.service';
import { toUserDto } from '../users/user.dto';

const PAGE_SIZE = 25;

class ListUsersQuery {
  @IsOptional()
  @IsString()
  @MaxLength(60)
  q?: string;

  @IsOptional()
  @IsIn(['buyer', 'seller', 'admin', 'courier'])
  role?: 'buyer' | 'seller' | 'admin' | 'courier';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;
}

class UpdateUserDto {
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  // Seller and courier roles are granted by their own review flows, not here.
  @IsOptional()
  @IsIn(['buyer', 'admin'])
  role?: 'buyer' | 'admin';
}

@Roles('admin')
@Controller('admin/users')
export class AdminUsersController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@Query() query: ListUsersQuery) {
    const where: Prisma.UserWhereInput = {};
    if (query.role) where.role = query.role;
    if (query.q?.trim()) {
      const q = query.q.trim();
      where.OR = [{ phone: { contains: q } }, { name: { contains: q, mode: 'insensitive' } }];
    }
    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: ((query.page ?? 1) - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
      this.prisma.user.count({ where }),
    ]);
    return { items: items.map(toUserDto), total };
  }

  // Disabling an account or changing its role would lock visitors out of the demo accounts.
  @DemoLocked()
  @Patch(':id')
  async update(
    @CurrentUser() admin: User,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateUserDto,
  ) {
    // An admin cannot lock themselves out or drop their own admin role.
    if (id === admin.id) throw new ApiError(403, 'forbidden', 'You cannot change your own account here');

    const target = await this.prisma.user.findUnique({ where: { id } });
    if (!target) throw new ApiError(404, 'not_found', 'User not found');

    // Role changes here only move between buyer and admin; a seller or courier
    // keeps the role their review flow granted.
    if (dto.role && target.role !== 'buyer' && target.role !== 'admin') {
      throw new ApiError(403, 'forbidden', 'This role is managed by its own review flow');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id },
        data: { isActive: dto.isActive, role: dto.role },
      });
      // Disabling an account or changing its role ends its open sessions.
      if (dto.isActive === false || (dto.role && dto.role !== target.role)) {
        await tx.session.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      return user;
    });
    return toUserDto(updated);
  }
}
