import { Injectable } from '@nestjs/common';
import type { Conversation, Listing, ListingMedia, Message, User } from '@prisma/client';
import type { ChatMessage, ChatSummary } from '@be3li/shared';
import { ApiError } from '../common/api-error';
import { PUBLIC_LISTING } from '../listings/listings.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';

const notFound = () => new ApiError(404, 'not_found', 'Conversation not found');
const MAX_LENGTH = 1000;

/**
 * Hides anything that looks like a phone number (7 or more digits, in Latin or
 * Arabic numerals, however they are spaced), so a sale stays on the platform
 * where the deposit and the delivery protect both sides.
 */
export function hidePhones(text: string): string {
  return text.replace(/(?:\+|00)?[0-9\u0660-\u0669\u06F0-\u06F9](?:[\s\-._()]*[0-9\u0660-\u0669\u06F0-\u06F9]){6,}/g, '•••');
}

type Row = Conversation & { listing: Listing & { media: ListingMedia[] }; buyer: User; seller: User; messages: Message[] };
const include = { listing: { include: { media: { orderBy: { order: 'asc' as const }, take: 1 } } }, buyer: true, seller: true, messages: { orderBy: { createdAt: 'desc' as const }, take: 1 } };

const messageDto = (m: Message, viewerId: string): ChatMessage => ({ id: m.id, body: m.body, imageId: m.imageId, mine: m.senderId === viewerId, createdAt: m.createdAt.toISOString() });

/** Chats between a buyer and the seller of a listing: text and photos, phone numbers hidden. */
@Injectable()
export class ChatsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  private summary(c: Row, viewer: User): ChatSummary {
    const asBuyer = c.buyerId === viewer.id;
    const readAt = asBuyer ? c.buyerReadAt : c.sellerReadAt;
    const last = c.messages[0];
    return {
      id: c.id,
      listing: { id: c.listingId, title: c.listing.title, coverImageId: c.listing.media[0]?.uploadId ?? null },
      // The buyer sees the shop; the seller sees the buyer's name, never a number.
      otherName: asBuyer ? (c.seller.businessName ?? c.seller.name ?? '') : (c.buyer.name ?? ''),
      otherId: asBuyer ? c.sellerId : c.buyerId,
      role: asBuyer ? 'buyer' : 'seller',
      lastMessage: last ? { body: last.body, hasImage: !!last.imageId, mine: last.senderId === viewer.id, createdAt: last.createdAt.toISOString() } : null,
      unread: !!last && last.senderId !== viewer.id && last.createdAt > readAt,
    };
  }

  /** Opens (or returns) the buyer's chat about a listing. */
  async start(user: User, listingId: string): Promise<ChatSummary> {
    if (user.role !== 'buyer' && user.role !== 'seller') throw new ApiError(403, 'forbidden', 'Only buyers and sellers can chat');
    const existing = await this.prisma.conversation.findUnique({ where: { listingId_buyerId: { listingId, buyerId: user.id } }, include });
    if (existing) return this.summary(existing, user);
    const listing = await this.prisma.listing.findFirst({ where: { AND: [PUBLIC_LISTING, { id: listingId }] } });
    if (!listing) throw new ApiError(404, 'not_found', 'Listing not found');
    if (listing.sellerId === user.id) throw new ApiError(403, 'own_listing', 'This is your own listing');
    const created = await this.prisma.conversation.create({ data: { listingId, buyerId: user.id, sellerId: listing.sellerId }, include });
    return this.summary(created, user);
  }

  async list(user: User): Promise<ChatSummary[]> {
    const rows = await this.prisma.conversation.findMany({
      // A chat nobody wrote in yet is not shown to the seller.
      where: { OR: [{ buyerId: user.id }, { sellerId: user.id, messages: { some: {} } }] },
      include,
      orderBy: { lastMessageAt: 'desc' },
      take: 100,
    });
    return rows.map((c) => this.summary(c, user));
  }

  async unreadCount(user: User): Promise<number> {
    return (await this.list(user)).filter((c) => c.unread).length;
  }

  private async mine(user: User, id: string): Promise<Row> {
    const row = await this.prisma.conversation.findUnique({ where: { id }, include });
    if (!row || (row.buyerId !== user.id && row.sellerId !== user.id)) throw notFound();
    return row;
  }

  /** The chat's messages, oldest first; opening it marks it read. */
  async messages(user: User, id: string): Promise<{ chat: ChatSummary; messages: ChatMessage[] }> {
    const row = await this.mine(user, id);
    const rows = await this.prisma.message.findMany({ where: { conversationId: id }, orderBy: { createdAt: 'desc' }, take: 200 });
    await this.prisma.conversation.update({ where: { id }, data: row.buyerId === user.id ? { buyerReadAt: new Date() } : { sellerReadAt: new Date() } });
    return { chat: { ...this.summary(row, user), unread: false }, messages: rows.reverse().map((m) => messageDto(m, user.id)) };
  }

  async send(user: User, id: string, input: { body?: string; imageId?: string }): Promise<ChatMessage> {
    const row = await this.mine(user, id);
    const body = hidePhones((input.body ?? '').trim()).slice(0, MAX_LENGTH);
    if (!body && !input.imageId) throw new ApiError(400, 'message_invalid', 'Write a message or attach a photo');
    if (input.imageId) {
      const image = await this.prisma.upload.findFirst({ where: { id: input.imageId, ownerId: user.id, purpose: 'chat_image' } });
      if (!image) throw new ApiError(400, 'message_invalid', 'Unknown photo');
    }
    const asBuyer = row.buyerId === user.id;
    const otherId = asBuyer ? row.sellerId : row.buyerId;
    const otherReadAt = asBuyer ? row.sellerReadAt : row.buyerReadAt;
    // One notification per unread stretch, not one per message.
    const otherIsCaughtUp = !row.messages[0] || row.messages[0].senderId !== user.id || row.messages[0].createdAt <= otherReadAt;
    const now = new Date();
    const message = await this.prisma.$transaction(async (tx) => {
      const created = await tx.message.create({ data: { conversationId: id, senderId: user.id, body, imageId: input.imageId, createdAt: now } });
      await tx.conversation.update({ where: { id }, data: { lastMessageAt: now, ...(asBuyer ? { buyerReadAt: now } : { sellerReadAt: now }) } });
      if (otherIsCaughtUp) await this.notifications.notify(otherId, 'chat_message', { title: row.listing.title, chatId: id }, tx);
      return created;
    });
    return messageDto(message, user.id);
  }

  /** May this user see this chat photo? Only the two people in the chat (and admins). */
  async canSeeImage(user: User, imageId: string): Promise<boolean> {
    if (user.role === 'admin') return true;
    const message = await this.prisma.message.findFirst({ where: { imageId, conversation: { OR: [{ buyerId: user.id }, { sellerId: user.id }] } } });
    return !!message;
  }

  /** For the admin team, when a chat or a message is reported. */
  async adminRead(id: string): Promise<{ buyer: string; seller: string; listingTitle: string; messages: (ChatMessage & { sender: 'buyer' | 'seller' })[] }> {
    const row = await this.prisma.conversation.findUnique({ where: { id }, include });
    if (!row) throw notFound();
    const rows = await this.prisma.message.findMany({ where: { conversationId: id }, orderBy: { createdAt: 'asc' }, take: 500 });
    return {
      buyer: `${row.buyer.name ?? ''} ${row.buyer.phone}`.trim(),
      seller: `${row.seller.businessName ?? row.seller.name ?? ''} ${row.seller.phone}`.trim(),
      listingTitle: row.listing.title,
      messages: rows.map((m) => ({ ...messageDto(m, ''), sender: m.senderId === row.buyerId ? ('buyer' as const) : ('seller' as const) })),
    };
  }
}
