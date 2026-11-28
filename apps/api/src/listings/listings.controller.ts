import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req } from '@nestjs/common';
import type { User } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import type { AttributeValues, AuctionInput, ItemCondition, ListingSort, ListingType, Market } from '@be3li/shared';
import type { Request } from 'express';
import { AuthService } from '../auth/auth.service';
import { ApprovedSeller, CurrentUser, Public, Roles } from '../auth/decorators';
import { ListingsService } from './listings.service';

const trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
const CONDITIONS = ['excellent', 'very_good', 'good', 'needs_repair'];
const PRICE = /^\d{1,11}(\.\d{1,3})?$/;

class ListingOptionsDto {
  @IsOptional() @IsIn(CONDITIONS)
  condition?: ItemCondition;

  @IsOptional() @IsObject()
  attributes?: AttributeValues;

  @IsOptional() @IsInt() @Min(1) @Max(100000)
  quantity?: number;

  @IsOptional() @IsBoolean()
  deliveryEnabled?: boolean;
}

class CreateListingDto extends ListingOptionsDto {
  @IsUUID()
  categoryId!: string;

  @IsIn(['new', 'used'])
  market!: Market;

  @IsString() @trim() @Length(3, 100)
  title!: string;

  @IsString() @trim() @Length(10, 4000)
  description!: string;

  @Transform(({ value }) => (typeof value === 'number' ? String(value) : value))
  @IsString() @Matches(PRICE)
  price!: string;

  @IsString() @trim() @Length(2, 60)
  city!: string;

  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) @IsUUID(undefined, { each: true })
  imageIds!: string[];

  @IsOptional() @IsIn(['photo', 'reel', 'auction'])
  listingType?: 'photo' | 'reel' | 'auction';

  /** Checked field by field in the service. */
  @IsOptional() @IsObject()
  auction?: AuctionInput;

  @IsOptional() @IsUUID()
  videoId?: string;
}

class UpdateListingDto extends ListingOptionsDto {
  @IsOptional() @IsUUID()
  categoryId?: string;

  @IsOptional() @IsIn(['new', 'used'])
  market?: Market;

  @IsOptional() @IsString() @trim() @Length(3, 100)
  title?: string;

  @IsOptional() @IsString() @trim() @Length(10, 4000)
  description?: string;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'number' ? String(value) : value))
  @IsString() @Matches(PRICE)
  price?: string;

  @IsOptional() @IsString() @trim() @Length(2, 60)
  city?: string;

  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) @IsUUID(undefined, { each: true })
  imageIds?: string[];
}

class SearchDto {
  @IsOptional() @IsString() @MaxLength(100)
  q?: string;

  @IsOptional() @IsIn(['new', 'used'])
  market?: Market;

  @IsOptional() @IsUUID()
  categoryId?: string;

  @IsOptional() @Type(() => Number) @IsNumber() @Min(0)
  priceMin?: number;

  @IsOptional() @Type(() => Number) @IsNumber() @Min(0)
  priceMax?: number;

  @IsOptional() @IsString() @MaxLength(60)
  city?: string;

  @IsOptional() @IsIn(CONDITIONS)
  condition?: ItemCondition;

  @IsOptional() @IsIn(['newest', 'cheapest'])
  sort?: ListingSort;

  @IsOptional() @IsIn(['photo', 'reel', 'auction'])
  listingType?: ListingType;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(500)
  page?: number;
}

class ReelsDto {
  @IsOptional() @IsIn(['new', 'used'])
  market?: Market;

  @IsOptional() @IsString() @MaxLength(100)
  q?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(500)
  page?: number;
}

class AdminListDto {
  @IsOptional() @IsString() @MaxLength(100)
  q?: string;

  @IsOptional() @IsIn(['active', 'hidden'])
  status?: 'active' | 'hidden';

  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page?: number;
}

class ReasonDto {
  @IsString() @trim() @Length(5, 500)
  reason!: string;
}

@Controller()
export class ListingsController {
  constructor(
    private readonly listings: ListingsService,
    private readonly auth: AuthService,
  ) {}

  @Public()
  @Get('listings')
  search(@Query() query: SearchDto) {
    return this.listings.search(query);
  }

  @Public()
  @Get('reels')
  reels(@Query() query: ReelsDto) {
    return this.listings.reels(query);
  }

  /** Public, but a signed-in owner or admin can also open a hidden listing. */
  @Public()
  @Get('listings/:id')
  async get(@Param('id', new ParseUUIDPipe()) id: string, @Req() req: Request) {
    const token = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null;
    const viewer = token ? await this.auth.authenticate(token).catch(() => null) : null;
    return this.listings.get(id, viewer);
  }

  /** Publishing is for sellers the admin team approved — enforced here, not in the app. */
  @ApprovedSeller()
  @Post('listings')
  create(@CurrentUser() user: User, @Body() dto: CreateListingDto) {
    return this.listings.create(user, dto);
  }

  @ApprovedSeller()
  @Patch('listings/:id')
  update(@CurrentUser() user: User, @Param('id', new ParseUUIDPipe()) id: string, @Body() dto: UpdateListingDto) {
    return this.listings.update(user, id, dto);
  }

  // A suspended seller can still take their own listings down.
  @Roles('seller')
  @Delete('listings/:id')
  @HttpCode(204)
  async remove(@CurrentUser() user: User, @Param('id', new ParseUUIDPipe()) id: string) {
    await this.listings.remove(user, id);
  }

  @Roles('seller')
  @Get('seller/listings')
  mine(@CurrentUser() user: User) {
    return this.listings.mine(user);
  }

  @Get('favorites')
  favorites(@CurrentUser() user: User) {
    return this.listings.favorites(user);
  }

  @Get('favorites/ids')
  favoriteIds(@CurrentUser() user: User) {
    return this.listings.favoriteIds(user);
  }

  @Put('favorites/:listingId')
  @HttpCode(204)
  async addFavorite(@CurrentUser() user: User, @Param('listingId', new ParseUUIDPipe()) listingId: string) {
    await this.listings.addFavorite(user, listingId);
  }

  @Delete('favorites/:listingId')
  @HttpCode(204)
  async removeFavorite(@CurrentUser() user: User, @Param('listingId', new ParseUUIDPipe()) listingId: string) {
    await this.listings.removeFavorite(user, listingId);
  }

  @Roles('admin')
  @Get('admin/listings')
  adminList(@Query() query: AdminListDto) {
    return this.listings.adminList(query);
  }

  @Roles('admin')
  @Post('admin/listings/:id/hide')
  @HttpCode(200)
  hide(@Param('id', new ParseUUIDPipe()) id: string, @Body() dto: ReasonDto) {
    return this.listings.setHidden(id, true, dto.reason);
  }

  @Roles('admin')
  @Post('admin/listings/:id/restore')
  @HttpCode(200)
  restore(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.listings.setHidden(id, false);
  }
}
