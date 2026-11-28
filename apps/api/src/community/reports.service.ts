import { Injectable } from '@nestjs/common';
import type { Report as Row, User } from '@prisma/client';
import type { AdminReport, ReportInput } from '@be3li/shared';
import { ApiError } from '../common/api-error';
import { PrismaService } from '../prisma/prisma.service';

const invalid = (message: string) => new ApiError(400, 'report_invalid', message);
/** Kept equal to the shared list by a test. */
export const REASONS: readonly string[] = ['fraud', 'prohibited', 'inappropriate', 'spam', 'wrong_category', 'other'];

/** Reports about a listing, a user or a chat message, for the admin team to act on. */
@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(user: User, input: ReportInput): Promise<{ id: string }> {
    if (!REASONS.includes(input.reason)) throw invalid('Choose a reason');
    const details = (input.details ?? '').trim().slice(0, 1000);
    if (input.reason === 'other' && details.length < 5) throw invalid('Describe the problem');

    // The thing reported must exist, be visible to the reporter, and not be their own.
    if (input.targetType === 'listing') {
      const listing = await this.prisma.listing.findFirst({ where: { id: input.targetId, status: { not: 'deleted' } } });
      if (!listing) throw new ApiError(404, 'not_found', 'Listing not found');
      if (listing.sellerId === user.id) throw invalid('You cannot report your own listing');
    } else if (input.targetType === 'user') {
      const target = await this.prisma.user.findUnique({ where: { id: input.targetId } });
      if (!target) throw new ApiError(404, 'not_found', 'User not found');
      if (target.id === user.id) throw invalid('You cannot report yourself');
    } else if (input.targetType === 'message') {
      const message = await this.prisma.message.findFirst({ where: { id: input.targetId, conversation: { OR: [{ buyerId: user.id }, { sellerId: user.id }] } } });
      if (!message) throw new ApiError(404, 'not_found', 'Message not found');
      if (message.senderId === user.id) throw invalid('You cannot report your own message');
    } else {
      throw invalid('Unknown target');
    }

    // Reporting the same thing again while it is still open changes nothing.
    const open = await this.prisma.report.findFirst({ where: { reporterId: user.id, targetType: input.targetType, targetId: input.targetId, status: 'open' } });
    if (open) return { id: open.id };
    const created = await this.prisma.report.create({ data: { reporterId: user.id, targetType: input.targetType, targetId: input.targetId, reason: input.reason, details } });
    return { id: created.id };
  }

  private async toAdmin(r: Row & { reporter: User }): Promise<AdminReport> {
    let target: AdminReport['target'] = { label: '—', listingId: null, userId: null, conversationId: null };
    if (r.targetType === 'listing') {
      const l = await this.prisma.listing.findUnique({ where: { id: r.targetId }, include: { seller: true } });
      if (l) target = { label: l.title, listingId: l.id, userId: l.sellerId, conversationId: null, listingStatus: l.status, userName: l.seller.businessName ?? l.seller.name ?? '' };
    } else if (r.targetType === 'user') {
      const u = await this.prisma.user.findUnique({ where: { id: r.targetId } });
      if (u) target = { label: `${u.businessName ?? u.name ?? ''} ${u.phone}`.trim(), listingId: null, userId: u.id, conversationId: null, userName: u.businessName ?? u.name ?? '' };
    } else {
      const m = await this.prisma.message.findUnique({ where: { id: r.targetId } });
      if (m) {
        const sender = await this.prisma.user.findUnique({ where: { id: m.senderId } });
        target = { label: m.body || '📷', listingId: null, userId: m.senderId, conversationId: m.conversationId, userName: sender?.businessName ?? sender?.name ?? '' };
      }
    }
    return {
      id: r.id,
      targetType: r.targetType as AdminReport['targetType'],
      reason: r.reason as AdminReport['reason'],
      details: r.details,
      status: r.status as AdminReport['status'],
      adminNote: r.adminNote,
      reporter: `${r.reporter.name ?? ''} ${r.reporter.phone}`.trim(),
      target,
      createdAt: r.createdAt.toISOString(),
    };
  }

  async adminList(status: 'open' | 'resolved' | 'dismissed' = 'open'): Promise<AdminReport[]> {
    const rows = await this.prisma.report.findMany({ where: { status }, include: { reporter: true }, orderBy: { createdAt: 'desc' }, take: 200 });
    return Promise.all(rows.map((r) => this.toAdmin(r)));
  }

  async openCount(): Promise<number> {
    return this.prisma.report.count({ where: { status: 'open' } });
  }

  /** Closes a report, either acted on (resolved) or not (dismissed). The action itself — hiding, disabling — is taken with the usual tools. */
  async close(id: string, status: 'resolved' | 'dismissed', note?: string): Promise<AdminReport> {
    const moved = await this.prisma.report.updateMany({ where: { id, status: 'open' }, data: { status, adminNote: note?.trim() || null, resolvedAt: new Date() } });
    if (moved.count === 0) throw new ApiError(404, 'not_found', 'Report not found');
    return this.toAdmin(await this.prisma.report.findUniqueOrThrow({ where: { id }, include: { reporter: true } }));
  }
}
