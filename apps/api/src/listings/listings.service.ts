import { Injectable } from '@nestjs/common';
import { Prisma, type Auction, type Category, type Listing as DbListing, type ListingMedia, type User } from '@prisma/client';
import type {
  AuctionInfo,
  AdminListing,
  AttributeField,
  AttributeValues,
  Listing,
  ListingCard,
  ListingInput,
  ListingPage,
  ListingQuery,
  ReelItem,
} from '@be3li/shared';
import { AuctionEntries } from '../auctions/auction-entries';
import { auctionTerms } from '../auctions/auction-terms';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';
import { ApiError } from '../common/api-error';
import { normalizeArabic, searchStems, searchTerms } from '../common/arabic';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { validateAttributes } from './attributes';

export const PAGE_SIZE = 20;
const MAX_IMAGES = 10;

type WithCard = DbListing & { media: ListingMedia[]; category: Category; auction: Auction | null };
type WithDetail = WithCard & { seller: User; category: Category & { parent: Category | null } };

export const cardInclude = { media: { orderBy: { order: 'asc' as const } }, category: true, auction: true };

/** An active listing from a seller in good standing — whatever its auction's state. */
export const SELLABLE_LISTING: Prisma.ListingWhereInput = {
  status: 'active',
  // Sold-out listings leave the market until stock is added again.
  quantity: { gt: 0 },
  seller: { role: 'seller', sellerStatus: 'approved', isActive: true },
  category: { isActive: true, OR: [{ parentId: null }, { parent: { isActive: true } }] },
  // Real estate shows only while its seller's subscription is paid (or in its 3-day grace).
  OR: [{ category: { isRealEstate: false } }, { seller: { subscription: { status: { in: ['active', 'grace'] } } } }],
};

/** A listing the public can see. An auction leaves the market the moment it ends. */
const PUBLIC: Prisma.ListingWhereInput = {
  AND: [SELLABLE_LISTING, { OR: [{ listingType: { not: 'auction' } }, { auction: { status: { in: ['scheduled', 'live'] } } }] }],
};

export const PUBLIC_LISTING = PUBLIC;

export function auctionInfo(a: Auction): AuctionInfo {
  return {
    id: a.id,
    status: a.status,
    startPrice: a.startPrice.toFixed(3),
    minIncrement: a.minIncrement.toFixed(3),
    buyNowPrice: a.buyNowPrice?.toFixed(3) ?? null,
    currentBid: a.currentBid?.toFixed(3) ?? null,
    bidCount: a.bidCount,
    startsAt: a.startsAt.toISOString(),
    endsAt: a.endsAt.toISOString(),
  };
}

const invalid = (message: string) => new ApiError(400, 'listing_invalid', message);

export function toCard(l: WithCard): ListingCard {
  return {
    id: l.id,
    title: l.title,
    price: l.price.toFixed(3),
    market: l.market,
    listingType: l.listingType,
    condition: l.condition,
    city: l.city,
    deliveryEnabled: l.deliveryEnabled,
    isRealEstate: l.category.isRealEstate,
    coverImageId: l.media.find((m) => m.type === 'image')?.uploadId ?? null,
    videoId: l.media.find((m) => m.type === 'video')?.uploadId ?? null,
    auction: l.auction ? auctionInfo(l.auction) : null,
    status: l.status,
    createdAt: l.createdAt.toISOString(),
  };
}

@Injectable()
export class ListingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
    private readonly auctionEntries: AuctionEntries,
    private readonly subscriptions: SubscriptionsService,
  ) {}

  /** A sub-category's fields are its main category's fields plus its own. */
  private schemaOf(category: Category & { parent: Category | null }): AttributeField[] {
    return [
      ...((category.parent?.attributesSchema ?? []) as unknown as AttributeField[]),
      ...(category.attributesSchema as unknown as AttributeField[]),
    ];
  }

  private toDetail(l: WithDetail, rating: { average: number | null; count: number } = { average: null, count: 0 }): Listing {
    return {
      ...toCard(l),
      description: l.description,
      quantity: l.quantity,
      attributes: l.attributes as AttributeValues,
      imageIds: l.media.filter((m) => m.type === 'image').map((m) => m.uploadId),
      hiddenReason: l.hiddenReason,
      category: { id: l.category.id, nameAr: l.category.nameAr, nameEn: l.category.nameEn, parentId: l.category.parentId },
      attributesSchema: this.schemaOf(l.category),
      seller: {
        id: l.seller.id,
        businessName: l.seller.businessName ?? l.seller.name ?? '',
        verified: l.seller.sellerStatus === 'approved',
        rating: rating.average,
        ratingCount: rating.count,
      },
      viewCount: l.viewCount,
      contact: l.category.isRealEstate ? { phone: l.seller.phone } : null,
    };
  }

  /**
   * Applies every publishing rule and returns the row data. `current` is the
   * listing being edited, so unchanged fields keep their value.
   */
  private async prepare(seller: User, input: Partial<ListingInput>, current?: WithDetail) {
    const categoryId = input.categoryId ?? current?.categoryId;
    const category = categoryId
      ? await this.prisma.category.findUnique({ where: { id: categoryId }, include: { parent: true, children: { where: { isActive: true }, take: 1 } } })
      : null;
    if (!category || !category.isActive || category.parent?.isActive === false) throw invalid('Category not found');
    // Listings go in the most specific category available.
    if (category.children.length > 0) throw invalid('Choose a sub-category');

    // Real estate is published under a paid monthly subscription, within the plan's limit.
    // (A listing already in real estate does not take a second place when it is edited.)
    if (category.isRealEstate) {
      await this.subscriptions.assertCanPublish(seller, current?.category.isRealEstate ? current.id : undefined);
    }

    const market = input.market ?? current?.market;
    if (market !== 'new' && market !== 'used') throw invalid('Choose the new or the used market');

    const condition = input.condition === undefined && current?.market === market ? current?.condition ?? undefined : input.condition;
    if (market === 'used' && !condition) throw invalid('Condition is required for used items');
    if (market === 'new' && condition) throw invalid('Condition applies to used items only');

    const title = (input.title ?? current?.title ?? '').trim();
    const description = (input.description ?? current?.description ?? '').trim();
    const city = (input.city ?? current?.city ?? '').trim();

    let price: Prisma.Decimal;
    try {
      price = new Prisma.Decimal(input.price ?? current?.price ?? '');
    } catch {
      throw invalid('Price must be a number');
    }
    if (!price.isFinite() || price.lte(0) || price.gte('100000000000') || price.decimalPlaces() > 3) {
      throw invalid('Price must be a positive amount with at most 3 decimals');
    }

    const attributes = validateAttributes(this.schemaOf(category), input.attributes ?? current?.attributes ?? {});
    if (!attributes.ok) throw invalid(attributes.error);

    const banned = await this.settings.findBannedWord(`${title} ${description}`);
    if (banned) throw new ApiError(422, 'content_not_allowed', `This content is not allowed on the platform ("${banned}")`);

    return {
      isRealEstate: category.isRealEstate,
      row: {
        categoryId: category.id,
        market,
        title,
        description,
        price,
        condition: market === 'used' ? condition! : null,
        attributes: attributes.value,
        city,
        // Real estate is contact-only: one property, never delivered.
        quantity: category.isRealEstate ? 1 : (input.quantity ?? current?.quantity ?? 1),
        deliveryEnabled: category.isRealEstate ? false : (input.deliveryEnabled ?? current?.deliveryEnabled ?? true),
        searchText: normalizeArabic(`${title} ${description} ${city}`),
        cityNorm: normalizeArabic(city),
      },
    };
  }

  /** Images must be this seller's own listing photos, not attached elsewhere. */
  private async checkImages(seller: User, imageIds: string[], listingId?: string) {
    if (imageIds.length < 1 || imageIds.length > MAX_IMAGES) throw invalid(`A listing needs 1 to ${MAX_IMAGES} photos`);
    if (new Set(imageIds).size !== imageIds.length) throw invalid('The same photo was added twice');
    const uploads = await this.prisma.upload.findMany({
      where: { id: { in: imageIds }, ownerId: seller.id, purpose: 'listing_image' },
      include: { media: true },
    });
    if (uploads.length !== imageIds.length) throw invalid('Unknown photo');
    if (uploads.some((u) => u.media && u.media.listingId !== listingId)) throw invalid('A photo is already used by another listing');
  }

  private detail(id: string) {
    return this.prisma.listing.findUnique({
      where: { id },
      include: { ...cardInclude, seller: true, category: { include: { parent: true } } },
    });
  }

  /** A reel's video must be this seller's own uploaded video, not attached elsewhere. */
  private async checkVideo(seller: User, videoId: string | undefined) {
    if (!videoId) throw invalid('A reel needs a video');
    const video = await this.prisma.upload.findFirst({ where: { id: videoId, ownerId: seller.id, purpose: 'listing_video' }, include: { media: true } });
    if (!video) throw invalid('Unknown video');
    if (video.media) throw invalid('This video is already used by another listing');
  }

  async create(seller: User, input: ListingInput): Promise<Listing> {
    const reel = input.listingType === 'reel';
    // An auction sells one item, delivered by be3li, starting at its start price.
    const terms = input.listingType === 'auction' ? auctionTerms(input.auction) : null;
    if (terms) input = { ...input, price: terms.startPrice.toFixed(3), quantity: 1, deliveryEnabled: true };
    const { row, isRealEstate } = await this.prepare(seller, input);
    if (terms && isRealEstate) throw invalid('Real estate cannot be sold by auction');
    await this.checkImages(seller, input.imageIds);
    if (reel) {
      // A reel is one video and one cover image.
      if (input.imageIds.length !== 1) throw invalid('A reel takes exactly one cover image');
      await this.checkVideo(seller, input.videoId);
    } else if (input.videoId) {
      throw invalid('Only reels carry a video');
    }
    const created = await this.prisma.listing.create({
      data: {
        ...row,
        sellerId: seller.id,
        listingType: reel ? 'reel' : terms ? 'auction' : 'photo',
        ...(terms ? { auction: { create: terms } } : {}),
        media: {
          create: [
            ...input.imageIds.map((uploadId, order) => ({ uploadId, order, type: 'image' })),
            ...(reel ? [{ uploadId: input.videoId!, order: 100, type: 'video' }] : []),
          ],
        },
      },
    });
    return this.toDetail((await this.detail(created.id))!);
  }

  private async owned(seller: User, id: string): Promise<WithDetail> {
    const listing = await this.detail(id);
    // Someone else's listing looks exactly like a missing one.
    if (!listing || listing.sellerId !== seller.id || listing.status === 'deleted') {
      throw new ApiError(404, 'not_found', 'Listing not found');
    }
    return listing;
  }

  async update(seller: User, id: string, input: Partial<ListingInput>): Promise<Listing> {
    const current = await this.owned(seller, id);
    if (current.auction) {
      // Bidders bid on what they saw: nothing changes after the first bid, and the price never does.
      if (current.auction.bidCount > 0) throw new ApiError(409, 'auction_has_bids', 'An auction cannot be changed after the first bid');
      input = { ...input, price: undefined, quantity: undefined, deliveryEnabled: undefined };
    }
    const { row } = await this.prepare(seller, input, current);
    if (input.imageIds) {
      await this.checkImages(seller, input.imageIds, id);
      if (current.listingType === 'reel' && input.imageIds.length !== 1) throw invalid('A reel takes exactly one cover image');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.listing.update({ where: { id }, data: row });
      if (input.imageIds) {
        // Only the images are replaced; a reel keeps its video.
        await tx.listingMedia.deleteMany({ where: { listingId: id, type: 'image' } });
        await tx.listingMedia.createMany({ data: input.imageIds.map((uploadId, order) => ({ listingId: id, uploadId, order, type: 'image' })) });
      }
    });
    return this.toDetail((await this.detail(id))!);
  }

  async remove(seller: User, id: string): Promise<void> {
    const current = await this.owned(seller, id);
    if (current.auction && current.auction.bidCount > 0 && ['live', 'awaiting_payment'].includes(current.auction.status)) {
      throw new ApiError(409, 'auction_has_bids', 'An auction cannot be removed after the first bid');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.listing.update({ where: { id }, data: { status: 'deleted' } });
      await tx.auction.updateMany({ where: { listingId: id, status: { in: ['scheduled', 'live'] } }, data: { status: 'cancelled' } });
      // Anyone who paid to enter and never got to bid gets the fee back.
      if (current.auction) await this.auctionEntries.refundAll(tx, current.auction.id);
    });
  }

  async mine(seller: User): Promise<ListingCard[]> {
    const rows = await this.prisma.listing.findMany({
      where: { sellerId: seller.id, status: { not: 'deleted' } },
      include: cardInclude,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toCard);
  }

  /**
   * Turns what the user typed into conditions. First by the core of each word
   * (so singular finds plural); if nothing matches, by spelling similarity, so
   * a typo still finds the listing. `approximate` says the second was used.
   */
  async textFilter(q: string | undefined, base: Prisma.ListingWhereInput[]): Promise<{ where: Prisma.ListingWhereInput[]; approximate: boolean }> {
    const stems = searchStems(q ?? '');
    if (stems.length === 0) return { where: [], approximate: false };
    // Every word of the search must begin a word of the listing (after «ال», «و», «ب», «لل» if present),
    // so «ساعة» finds «الساعات» but not «مساعدة».
    const starts = ['', 'ال', 'و', 'وال', 'ب', 'بال', 'لل', 'ل'];
    const exact: Prisma.ListingWhereInput[] = stems.map((stem) => ({
      OR: [{ searchText: { startsWith: stem } }, ...starts.map((prefix) => ({ searchText: { contains: ` ${prefix}${stem}` } }))],
    }));
    if ((await this.prisma.listing.count({ where: { AND: [...base, ...exact] } })) > 0) return { where: exact, approximate: false };

    // Nothing matched as written: look for words spelled almost like it, keeping only the closest ones.
    let ids: string[] | null = null;
    for (const term of searchTerms(q ?? '')) {
      if (term.length < 3) continue;
      const rows = await this.prisma.$queryRaw<{ id: string; score: number }[]>`
        SELECT id, word_similarity(${term}, search_text)::float8 AS score FROM listings
        WHERE status = 'active' AND word_similarity(${term}, search_text) >= 0.4 ORDER BY score DESC LIMIT 200`;
      const best = rows[0]?.score ?? 0;
      const found = rows.filter((r) => r.score >= best - 0.1).map((r) => r.id);
      ids = ids === null ? found : ids.filter((id) => found.includes(id));
    }
    return ids && ids.length > 0 ? { where: [{ id: { in: ids } }], approximate: true } : { where: exact, approximate: false };
  }

  async search(query: ListingQuery): Promise<ListingPage> {
    const and: Prisma.ListingWhereInput[] = [PUBLIC];
    if (query.market) and.push({ market: query.market });
    if (query.listingType) and.push({ listingType: query.listingType });
    if (query.condition) and.push({ condition: query.condition });
    if (query.categoryId) and.push({ OR: [{ categoryId: query.categoryId }, { category: { parentId: query.categoryId } }] });
    if (query.priceMin !== undefined) and.push({ price: { gte: query.priceMin } });
    if (query.priceMax !== undefined) and.push({ price: { lte: query.priceMax } });
    if (query.city?.trim()) and.push({ cityNorm: { contains: normalizeArabic(query.city) } });
    const text = await this.textFilter(query.q, and);
    and.push(...text.where);

    const where = { AND: and };
    const page = query.page ?? 1;
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.listing.findMany({
        where,
        include: cardInclude,
        orderBy: query.sort === 'cheapest' ? [{ price: 'asc' }, { createdAt: 'desc' }] : [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
      this.prisma.listing.count({ where }),
    ]);
    return { items: rows.map(toCard), total, page, pageSize: PAGE_SIZE, approximate: text.approximate };
  }

  async reels(query: { market?: 'new' | 'used'; page?: number; q?: string }): Promise<{ items: ReelItem[]; total: number }> {
    const base: Prisma.ListingWhereInput[] = [PUBLIC, { listingType: 'reel' as const }, ...(query.market ? [{ market: query.market }] : [])];
    const where = { AND: [...base, ...(await this.textFilter(query.q, base)).where] };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.listing.findMany({ where, include: { ...cardInclude, seller: true }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip: ((query.page ?? 1) - 1) * PAGE_SIZE, take: PAGE_SIZE }),
      this.prisma.listing.count({ where }),
    ]);
    return {
      total,
      items: rows.map((l) => ({
        ...toCard(l),
        quantity: l.quantity,
        description: l.description,
        seller: { id: l.seller.id, businessName: l.seller.businessName ?? l.seller.name ?? '', verified: l.seller.sellerStatus === 'approved' },
      })),
    };
  }

  /** Public detail. The owner and admins can also open a hidden listing. */
  async get(id: string, viewer?: User | null, includeEndedAuction = false): Promise<Listing> {
    const listing = await this.detail(id);
    const notFound = new ApiError(404, 'not_found', 'Listing not found');
    if (!listing || listing.status === 'deleted') throw notFound;
    const privileged = viewer && (viewer.role === 'admin' || viewer.id === listing.sellerId);
    if (!privileged) {
      // An ended auction stays readable on its own page, so bidders can see how it went.
      const rule = includeEndedAuction ? { ...SELLABLE_LISTING, quantity: undefined } : PUBLIC;
      const visible = await this.prisma.listing.count({ where: { AND: [rule, { id }] } });
      if (!visible) throw notFound;
      // Counted for the seller's dashboard; a failure here must not break the page.
      void this.prisma.listing.update({ where: { id }, data: { viewCount: { increment: 1 } } }).catch(() => undefined);
    }
    const stars = await this.prisma.review.aggregate({ where: { subjectId: listing.sellerId, subjectRole: 'seller' }, _avg: { rating: true }, _count: true });
    return this.toDetail(listing, { average: stars._avg.rating === null ? null : Math.round(stars._avg.rating * 10) / 10, count: stars._count });
  }

  // ---- favorites ----

  async addFavorite(user: User, listingId: string): Promise<void> {
    const visible = await this.prisma.listing.count({ where: { AND: [PUBLIC, { id: listingId }] } });
    if (!visible) throw new ApiError(404, 'not_found', 'Listing not found');
    await this.prisma.favorite.upsert({
      where: { userId_listingId: { userId: user.id, listingId } },
      create: { userId: user.id, listingId },
      update: {},
    });
  }

  async removeFavorite(user: User, listingId: string): Promise<void> {
    await this.prisma.favorite.deleteMany({ where: { userId: user.id, listingId } });
  }

  /** Favorites that are still on sale; hidden or removed ones drop out. */
  async favorites(user: User): Promise<ListingCard[]> {
    const rows = await this.prisma.favorite.findMany({
      where: { userId: user.id, listing: PUBLIC },
      include: { listing: { include: cardInclude } },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((f) => toCard(f.listing));
  }

  async favoriteIds(user: User): Promise<string[]> {
    const rows = await this.prisma.favorite.findMany({ where: { userId: user.id, listing: PUBLIC }, select: { listingId: true } });
    return rows.map((r) => r.listingId);
  }

  // ---- admin ----

  private toAdmin(l: WithCard & { seller: User }): AdminListing {
    return {
      ...toCard(l),
      hiddenReason: l.hiddenReason,
      seller: { id: l.seller.id, businessName: l.seller.businessName ?? l.seller.name ?? '', phone: l.seller.phone },
    };
  }

  async adminList(query: { q?: string; status?: 'active' | 'hidden'; page?: number }) {
    const and: Prisma.ListingWhereInput[] = [{ status: query.status ?? { not: 'deleted' } }];
    for (const term of searchTerms(query.q ?? '')) and.push({ searchText: { contains: term } });
    const where = { AND: and };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.listing.findMany({
        where,
        include: { ...cardInclude, seller: true },
        orderBy: { createdAt: 'desc' },
        skip: ((query.page ?? 1) - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
      this.prisma.listing.count({ where }),
    ]);
    return { items: rows.map((r) => this.toAdmin(r)), total };
  }

  /** Hides a listing from the public (with a reason for the seller), or restores it. */
  async setHidden(id: string, hidden: boolean, reason?: string): Promise<AdminListing> {
    const from = hidden ? 'active' : 'hidden';
    return this.prisma.$transaction(async (tx) => {
      const moved = await tx.listing.updateMany({
        where: { id, status: from },
        data: { status: hidden ? 'hidden' : 'active', hiddenReason: hidden ? reason : null },
      });
      if (moved.count === 0) throw new ApiError(404, 'not_found', 'Listing not found');
      if (hidden) {
        // Hiding an auction stops it for good: nobody is left owing a deposit for it.
        const auction = await tx.auction.findFirst({ where: { listingId: id, status: { in: ['scheduled', 'live', 'awaiting_payment'] } } });
        if (auction) {
          await tx.auction.update({ where: { id: auction.id }, data: { status: 'cancelled', offeredToId: null, offeredAmount: null, offerExpiresAt: null } });
          await tx.order.updateMany({ where: { auctionId: auction.id, status: 'pending_deposit' }, data: { status: 'cancelled', cancelledBy: 'admin', cancelReason: reason } });
          await this.auctionEntries.refundAll(tx, auction.id);
        }
      }
      const listing = await tx.listing.findUniqueOrThrow({ where: { id }, include: { ...cardInclude, seller: true } });
      await this.notifications.notify(listing.sellerId, hidden ? 'listing_hidden' : 'listing_restored', { reason, title: listing.title }, tx);
      return this.toAdmin(listing);
    });
  }
}
