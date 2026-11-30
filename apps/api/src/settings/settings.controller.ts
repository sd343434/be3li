import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsNumber, IsOptional, IsString, Length, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { DemoLocked, Public, Roles } from '../auth/decorators';
import { SettingsService } from './settings.service';

class RegionDto {
  @IsString() @Length(1, 40)
  id!: string;

  @IsString() @Length(1, 60)
  ar!: string;

  @IsString() @Length(1, 60)
  en!: string;
}

class UpdateSettingsDto {
  @IsOptional() @IsString() @Length(2, 2)
  country?: string;

  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => RegionDto)
  regions?: RegionDto[];

  @IsOptional() @IsString() @Length(3, 3)
  currency?: string;

  @IsOptional() @IsNumber()
  depositPercent?: number;

  @IsOptional() @IsNumber()
  commissionPercent?: number;

  @IsOptional() @IsNumber()
  deliveryBaseFee?: number;

  @IsOptional() @IsNumber()
  deliveryFeePerKm?: number;

  @IsOptional() @IsIn(['distance', 'fixed'])
  deliveryFeeMode?: 'distance' | 'fixed';

  @IsOptional() @IsNumber()
  deliveryFixedFee?: number;

  @IsOptional() @IsNumber()
  sameDayExtraFee?: number;

  @IsOptional() @IsNumber()
  courierSharePercent?: number;

  @IsOptional() @IsBoolean()
  autoAssign?: boolean;

  @IsOptional() @IsBoolean()
  sameDayEnabled?: boolean;

  @IsOptional() @IsBoolean()
  cardPaymentsEnabled?: boolean;

  @IsOptional() @IsString() @Length(0, 60)
  cliqAlias?: string;

  @IsOptional() @IsString() @Length(0, 60)
  cliqName?: string;

  @IsOptional() @IsNumber()
  sameDayPlatformFee?: number;

  @IsOptional() @IsNumber()
  auctionEntryPercent?: number;

  @IsOptional() @IsNumber()
  auctionSellerPercentLow?: number;

  @IsOptional() @IsNumber()
  auctionSellerPercentHigh?: number;

  @IsOptional() @IsNumber()
  auctionBuyerFlatFee?: number;

  @IsOptional() @IsNumber()
  auctionBuyerPercentMid?: number;

  @IsOptional() @IsNumber()
  auctionBuyerPercentHigh?: number;
}

@Controller()
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Public()
  @Get('settings')
  get() {
    return this.settings.publicSettings();
  }

  @Roles('admin')
  @Get('admin/settings')
  all() {
    return this.settings.all();
  }

  @Roles('admin')
  // Where money goes is not for a shared demo account to change.
  @DemoLocked('cliqAlias', 'cliqName', 'cardPaymentsEnabled')
  @Patch('admin/settings')
  update(@Body() dto: UpdateSettingsDto) {
    return this.settings.update(dto);
  }
}
