import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import type { User } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import type { ApplicationStatus } from '@be3li/shared';
import { CurrentUser, Roles } from '../auth/decorators';
import { SellersService } from './sellers.service';

const trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

class ApplyDto {
  @IsString() @trim() @Length(2, 80)
  businessName!: string;

  @IsString() @MaxLength(32)
  contactPhone!: string;

  // Checked against the platform's regions by the service.
  @IsString() @Length(1, 40)
  governorate!: string;

  @IsString() @trim() @Length(2, 60)
  city!: string;

  @IsString() @trim() @Length(5, 200)
  address!: string;

  @IsString() @trim() @Length(2, 80)
  activityType!: string;

  @IsUUID()
  idDocumentId!: string;

  @IsOptional() @IsUUID()
  commercialRegisterId?: string;

  @IsLatitude()
  pickupLat!: number;

  @IsLongitude()
  pickupLng!: number;

  @IsString() @trim() @Length(5, 200)
  pickupAddress!: string;
}

class ReasonDto {
  @IsString() @trim() @Length(5, 500)
  reason!: string;
}

class CommissionDto {
  // null clears the seller's own rate.
  @ValidateIf((_, v) => v !== null) @IsNumber() @Min(0) @Max(50)
  percent!: number | null;
}

class ListQuery {
  @IsOptional() @IsIn(['pending', 'approved', 'rejected'])
  status?: ApplicationStatus;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page?: number;
}

@Controller('seller')
export class SellerController {
  constructor(private readonly sellers: SellersService) {}

  @Get('application')
  mine(@CurrentUser() user: User) {
    return this.sellers.latestFor(user.id);
  }

  @Post('application')
  apply(@CurrentUser() user: User, @Body() dto: ApplyDto) {
    return this.sellers.apply(user, dto);
  }
}

@Roles('admin')
@Controller('admin')
export class AdminSellersController {
  constructor(private readonly sellers: SellersService) {}

  @Get('seller-applications')
  list(@Query() query: ListQuery) {
    return this.sellers.list(query.status ?? 'pending', query.page ?? 1);
  }

  @Get('seller-applications/:id')
  get(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.sellers.get(id);
  }

  @Post('seller-applications/:id/approve')
  @HttpCode(200)
  approve(@CurrentUser() admin: User, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.sellers.review(id, admin, { approve: true });
  }

  /** A rejection always carries a written reason the applicant can act on. */
  @Post('seller-applications/:id/reject')
  @HttpCode(200)
  reject(@CurrentUser() admin: User, @Param('id', new ParseUUIDPipe()) id: string, @Body() dto: ReasonDto) {
    return this.sellers.review(id, admin, { approve: false, reason: dto.reason });
  }

  @Post('sellers/:userId/suspend')
  @HttpCode(200)
  suspend(@Param('userId', new ParseUUIDPipe()) userId: string, @Body() dto: ReasonDto) {
    return this.sellers.setSuspended(userId, true, dto.reason);
  }

  @Post('sellers/:userId/reinstate')
  @HttpCode(200)
  reinstate(@Param('userId', new ParseUUIDPipe()) userId: string) {
    return this.sellers.setSuspended(userId, false);
  }

  @Patch('sellers/:userId/commission')
  commission(@Param('userId', new ParseUUIDPipe()) userId: string, @Body() dto: CommissionDto) {
    return this.sellers.setCommission(userId, dto.percent);
  }
}
