import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import type { User } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, IsUUID, Length, Matches } from 'class-validator';
import type { DeliverySpeed } from '@be3li/shared';
import type { Request } from 'express';
import { AuthService } from '../auth/auth.service';
import { CurrentUser, Public, Roles } from '../auth/decorators';
import { AuctionsService } from './auctions.service';

class BidDto {
  @Transform(({ value }) => (typeof value === 'number' ? String(value) : value))
  @IsString() @Matches(/^\d{1,11}(\.\d{1,3})?$/)
  amount!: string;
}

class JoinDto {
  @IsOptional() @IsIn(['card', 'wallet'])
  method?: 'card' | 'wallet';
}

class AuctionCheckoutDto {
  @IsUUID()
  addressId!: string;

  @IsOptional() @IsIn(['same_day', 'next_day'])
  deliverySpeed?: DeliverySpeed;
}

class CancelAuctionDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString() @Length(5, 500)
  reason!: string;
}

@Controller()
export class AuctionsController {
  constructor(
    private readonly auctions: AuctionsService,
    private readonly auth: AuthService,
  ) {}

  @Public()
  @Get('auctions')
  list(@Query('q') q?: string) {
    return this.auctions.list(typeof q === 'string' ? q.slice(0, 100) : undefined);
  }

  /** Public, but a signed-in viewer also learns where they stand. */
  @Public()
  @Get('auctions/:id')
  async get(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    const token = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null;
    return this.auctions.get(id, token ? await this.auth.authenticate(token).catch(() => null) : null);
  }

  @Post('auctions/:id/join')
  @HttpCode(200)
  join(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string, @Body() dto: JoinDto) {
    return this.auctions.join(user, id, dto.method);
  }

  @Post('auctions/:id/bids')
  @HttpCode(200)
  bid(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string, @Body() dto: BidDto) {
    return this.auctions.bid(user, id, dto.amount);
  }

  @Post('auctions/:id/buy-now')
  @HttpCode(200)
  buyNow(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.auctions.buyNow(user, id);
  }

  @Post('auctions/:id/checkout')
  @HttpCode(200)
  checkout(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AuctionCheckoutDto) {
    return this.auctions.checkout(user, id, dto.addressId, dto.deliverySpeed);
  }

  @Roles('admin')
  @Post('admin/auctions/:id/cancel')
  @HttpCode(204)
  async cancel(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelAuctionDto) {
    await this.auctions.cancel(id, dto.reason);
  }
}
