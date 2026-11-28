import { Body, Controller, Delete, Get, HttpCode, Injectable, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import type { Banner as Row, Category } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import type { AdminBanner, Banner, BannerInput } from '@be3li/shared';
import { Public, Roles } from '../auth/decorators';
import { ApiError } from '../common/api-error';
import { PrismaService } from '../prisma/prisma.service';

const invalid = (message: string) => new ApiError(400, 'banner_invalid', message);
const trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

/** A tap may lead to a screen of the app (a path) or to a secure web address — nothing else. */
export function safeLink(link: string | undefined): string {
  const value = (link ?? '').trim();
  if (!value) return '';
  if (/^\/(?!\/)[\w\-./?=&%]*$/.test(value)) return value;
  try {
    if (new URL(value).protocol === 'https:') return value;
  } catch {
    /* not an address */
  }
  throw invalid('The link must be a path inside the app or an https address');
}

/** Advertising banners the admin team places at the top of the market, the auctions, or one category. */
@Injectable()
export class BannersService {
  constructor(private readonly prisma: PrismaService) {}

  private dto = (b: Row): Banner => ({ id: b.id, imageId: b.imageId, title: b.title, linkUrl: b.linkUrl });
  private admin = (b: Row & { category: Category | null }): AdminBanner => ({
    ...this.dto(b),
    placement: b.placement as AdminBanner['placement'],
    categoryId: b.categoryId,
    categoryNameAr: b.category?.nameAr ?? null,
    categoryNameEn: b.category?.nameEn ?? null,
    sortOrder: b.sortOrder,
    isActive: b.isActive,
  });

  /** What to show at the top of a place. A category shows its own banners (or its main category's), else the market's. */
  async forPlace(placement: 'home' | 'auctions', categoryId?: string): Promise<Banner[]> {
    const find = (where: object) => this.prisma.banner.findMany({ where: { isActive: true, ...where }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }], take: 10 });
    if (placement === 'auctions') return (await find({ placement: 'auctions' })).map(this.dto);
    if (categoryId) {
      const category = await this.prisma.category.findUnique({ where: { id: categoryId } });
      const ids = [categoryId, ...(category?.parentId ? [category.parentId] : [])];
      const own = await find({ placement: 'category', categoryId: { in: ids } });
      if (own.length > 0) return own.map(this.dto);
    }
    return (await find({ placement: 'home' })).map(this.dto);
  }

  private async check(input: Partial<BannerInput>, current?: Row) {
    const placement = input.placement ?? current?.placement;
    if (placement !== 'home' && placement !== 'auctions' && placement !== 'category') throw invalid('Choose where the banner appears');
    const categoryId = placement === 'category' ? (input.categoryId ?? current?.categoryId ?? null) : null;
    if (placement === 'category' && !(categoryId && (await this.prisma.category.findUnique({ where: { id: categoryId } })))) throw invalid('Choose a category');
    const imageId = input.imageId ?? current?.imageId;
    // Only a picture uploaded as a banner can be one.
    if (!imageId || !(await this.prisma.upload.findFirst({ where: { id: imageId, purpose: 'banner_image' } }))) throw invalid('Upload the banner image');
    return {
      placement,
      categoryId,
      imageId,
      title: (input.title ?? current?.title ?? '').trim().slice(0, 80),
      linkUrl: input.linkUrl === undefined ? (current?.linkUrl ?? '') : safeLink(input.linkUrl),
      sortOrder: input.sortOrder ?? current?.sortOrder ?? 0,
      isActive: input.isActive ?? current?.isActive ?? true,
    };
  }

  async list(): Promise<AdminBanner[]> {
    return (await this.prisma.banner.findMany({ include: { category: true }, orderBy: [{ placement: 'asc' }, { sortOrder: 'asc' }, { createdAt: 'desc' }] })).map(this.admin);
  }

  async create(input: BannerInput): Promise<AdminBanner> {
    return this.admin(await this.prisma.banner.create({ data: await this.check(input), include: { category: true } }));
  }

  async update(id: string, input: Partial<BannerInput>): Promise<AdminBanner> {
    const current = await this.prisma.banner.findUnique({ where: { id } });
    if (!current) throw new ApiError(404, 'not_found', 'Banner not found');
    return this.admin(await this.prisma.banner.update({ where: { id }, data: await this.check(input, current), include: { category: true } }));
  }

  async remove(id: string): Promise<void> {
    const gone = await this.prisma.banner.deleteMany({ where: { id } });
    if (gone.count === 0) throw new ApiError(404, 'not_found', 'Banner not found');
  }
}

class BannerDto {
  @IsOptional() @IsIn(['home', 'auctions', 'category'])
  placement?: 'home' | 'auctions' | 'category';

  @IsOptional() @IsUUID()
  categoryId?: string;

  @IsOptional() @IsUUID()
  imageId?: string;

  @IsOptional() @IsString() @trim() @MaxLength(80)
  title?: string;

  @IsOptional() @IsString() @trim() @MaxLength(300)
  linkUrl?: string;

  @IsOptional() @IsInt() @Min(0) @Max(1000)
  sortOrder?: number;

  @IsOptional() @IsBoolean()
  isActive?: boolean;
}

@Controller()
export class BannersController {
  constructor(private readonly banners: BannersService) {}

  @Public()
  @Get('banners')
  forPlace(@Query('placement') placement?: string, @Query('categoryId') categoryId?: string) {
    const id = categoryId && /^[0-9a-f-]{36}$/i.test(categoryId) ? categoryId : undefined;
    return this.banners.forPlace(placement === 'auctions' ? 'auctions' : 'home', id);
  }

  @Roles('admin')
  @Get('admin/banners')
  list() {
    return this.banners.list();
  }

  @Roles('admin')
  @Post('admin/banners')
  create(@Body() dto: BannerDto) {
    return this.banners.create(dto as BannerInput);
  }

  @Roles('admin')
  @Patch('admin/banners/:id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: BannerDto) {
    return this.banners.update(id, dto);
  }

  @Roles('admin')
  @Delete('admin/banners/:id')
  @HttpCode(204)
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.banners.remove(id);
  }
}
