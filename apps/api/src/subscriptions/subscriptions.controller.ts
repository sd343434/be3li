import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import type { User } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Length, Max, Min, ValidateIf } from 'class-validator';
import { CurrentUser, Public, Roles } from '../auth/decorators';
import { SubscriptionsService } from './subscriptions.service';

const trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

class SubscribeDto {
  @IsUUID()
  planId!: string;

  @IsOptional() @IsIn(['card', 'wallet'])
  method?: 'card' | 'wallet';

  @IsOptional() @IsBoolean()
  autoRenew?: boolean;
}

class AutoRenewDto {
  @IsBoolean()
  autoRenew!: boolean;
}

class PlanDto {
  @IsString() @trim() @Length(2, 40)
  nameAr!: string;

  @IsString() @trim() @Length(2, 40)
  nameEn!: string;

  @IsNumber() @Min(0.001) @Max(100000)
  price!: number;

  /** null = unlimited */
  @ValidateIf((o: PlanDto) => o.maxListings !== null && o.maxListings !== undefined)
  @IsInt() @Min(1) @Max(100000)
  maxListings?: number | null;

  @IsOptional() @IsInt() @Min(0) @Max(1000)
  sortOrder?: number;

  @IsOptional() @IsBoolean()
  isActive?: boolean;
}

@Controller()
export class SubscriptionsController {
  constructor(private readonly subscriptions: SubscriptionsService) {}

  @Public()
  @Get('subscription-plans')
  plans() {
    return this.subscriptions.plans();
  }

  @Get('subscription')
  mine(@CurrentUser() user: User) {
    return this.subscriptions.mine(user);
  }

  @Post('subscription')
  @HttpCode(200)
  subscribe(@CurrentUser() user: User, @Body() dto: SubscribeDto) {
    return this.subscriptions.subscribe(user, dto.planId, dto.method, dto.autoRenew);
  }

  @Put('subscription/auto-renew')
  autoRenew(@CurrentUser() user: User, @Body() dto: AutoRenewDto) {
    return this.subscriptions.setAutoRenew(user, dto.autoRenew);
  }

  @Roles('admin')
  @Get('admin/subscription-plans')
  allPlans() {
    return this.subscriptions.plans(true);
  }

  @Roles('admin')
  @Post('admin/subscription-plans')
  createPlan(@Body() dto: PlanDto) {
    return this.subscriptions.createPlan(dto);
  }

  @Roles('admin')
  @Put('admin/subscription-plans/:id')
  updatePlan(@Param('id', ParseUUIDPipe) id: string, @Body() dto: PlanDto) {
    return this.subscriptions.updatePlan(id, dto);
  }

  @Roles('admin')
  @Get('admin/subscriptions')
  subscribers() {
    return this.subscriptions.subscribers();
  }
}
