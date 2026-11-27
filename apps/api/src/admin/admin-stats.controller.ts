import { Controller, Get } from '@nestjs/common';
import type { AdminStats } from '@be3li/shared';
import { Roles } from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';
import { toUserDto } from '../users/user.dto';

const DAY = 24 * 60 * 60 * 1000;
const DAYS = 7;

/** Midnight UTC of the day `date` falls on. */
const dayStart = (date: Date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));

/** Numbers for the admin dashboard home. Everything here is counted live. */
@Roles('admin')
@Controller('admin/stats')
export class AdminStatsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async stats(): Promise<AdminStats> {
    const today = dayStart(new Date());
    const since = new Date(today.getTime() - (DAYS - 1) * DAY);
    const p = this.prisma;

    const [
      applicationGroups,
      usersTotal,
      sellersApproved,
      sellersSuspended,
      categoriesTotal,
      categoriesActive,
      newUsers,
      submitted,
      reviewed,
      recentApplications,
      recentUsers,
      mainCategories,
    ] = await Promise.all([
      p.sellerApplication.groupBy({ by: ['status'], _count: { _all: true } }),
      p.user.count(),
      p.user.count({ where: { role: 'seller', sellerStatus: 'approved' } }),
      p.user.count({ where: { role: 'seller', sellerStatus: 'suspended' } }),
      p.category.count(),
      p.category.count({ where: { isActive: true } }),
      p.user.findMany({ where: { createdAt: { gte: since } }, select: { createdAt: true } }),
      p.sellerApplication.findMany({ where: { createdAt: { gte: since } }, select: { createdAt: true } }),
      p.sellerApplication.findMany({
        where: { reviewedAt: { gte: since } },
        select: { reviewedAt: true, status: true },
      }),
      p.sellerApplication.findMany({
        orderBy: { createdAt: 'desc' },
        take: 12,
        include: { user: { select: { phone: true, name: true } } },
      }),
      p.user.findMany({ orderBy: { createdAt: 'desc' }, take: 3 }),
      p.category.findMany({
        where: { parentId: null },
        orderBy: [{ sortOrder: 'asc' }, { nameAr: 'asc' }],
        take: 6,
        select: { id: true, nameAr: true, nameEn: true, isActive: true, _count: { select: { children: true } } },
      }),
    ]);

    const count = (status: string) => applicationGroups.find((g) => g.status === status)?._count._all ?? 0;
    const applications = { pending: count('pending'), approved: count('approved'), rejected: count('rejected') };

    const days = Array.from({ length: DAYS }, (_, i) => {
      const from = since.getTime() + i * DAY;
      const inDay = (d: Date | null) => !!d && d.getTime() >= from && d.getTime() < from + DAY;
      return {
        date: new Date(from).toISOString().slice(0, 10),
        newUsers: newUsers.filter((u) => inDay(u.createdAt)).length,
        applications: submitted.filter((a) => inDay(a.createdAt)).length,
        approved: reviewed.filter((a) => a.status === 'approved' && inDay(a.reviewedAt)).length,
        rejected: reviewed.filter((a) => a.status === 'rejected' && inDay(a.reviewedAt)).length,
      };
    });

    return {
      applications: { ...applications, total: applications.pending + applications.approved + applications.rejected },
      users: { total: usersTotal, sellersApproved, sellersSuspended },
      categories: { total: categoriesTotal, active: categoriesActive },
      days,
      recentApplications: recentApplications.map((a) => ({
        id: a.id,
        businessName: a.businessName,
        status: a.status,
        applicantPhone: a.user.phone,
        applicantName: a.user.name,
        createdAt: a.createdAt.toISOString(),
      })),
      recentUsers: recentUsers.map(toUserDto),
      mainCategories: mainCategories.map((c) => ({
        id: c.id,
        nameAr: c.nameAr,
        nameEn: c.nameEn,
        isActive: c.isActive,
        children: c._count.children,
      })),
    };
  }
}
