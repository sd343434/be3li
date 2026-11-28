import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import type { User } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsNumber, IsOptional, IsString, IsUUID, Length } from 'class-validator';
import { CurrentUser, Roles } from '../auth/decorators';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';
import { WalletService } from './wallet.service';

class TopUpDto {
  @IsNumber()
  amount!: number;
}

class TopUpRequestDto {
  @IsNumber()
  amount!: number;

  @IsUUID()
  receiptId!: string;
}

class ApproveDto {
  /** The amount that actually arrived, when it differs from what the user typed. */
  @IsOptional() @IsNumber()
  amount?: number;
}

class RejectDto {
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @Length(5, 300)
  reason!: string;
}

class AdjustDto {
  @IsNumber()
  amount!: number;

  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @Length(5, 300)
  reason!: string;
}

@Controller()
export class WalletController {
  constructor(
    private readonly wallet: WalletService,
    private readonly subscriptions: SubscriptionsService,
  ) {}

  @Get('wallet')
  get(@CurrentUser() user: User) {
    return this.wallet.get(user);
  }

  @Post('wallet/topup')
  @HttpCode(200)
  async topUp(@CurrentUser() user: User, @Body() dto: TopUpDto) {
    await this.wallet.topUp(user, dto.amount);
    // A subscription waiting for balance renews the moment the money arrives.
    await this.subscriptions.tick(new Date(), user.id);
    return this.wallet.get(user);
  }

  @Roles('admin')
  @Post('admin/users/:id/wallet')
  @HttpCode(200)
  async adjust(@Param('id', new ParseUUIDPipe()) id: string, @Body() dto: AdjustDto) {
    const result = await this.wallet.adjust(id, dto.amount, dto.reason);
    await this.subscriptions.tick(new Date(), id);
    return result;
  }

  // ---- top-up by transfer ----

  @Post('wallet/topup-requests')
  requestTopUp(@CurrentUser() user: User, @Body() dto: TopUpRequestDto) {
    return this.wallet.requestTopUp(user, dto.amount, dto.receiptId);
  }

  @Get('wallet/topup-requests')
  myRequests(@CurrentUser() user: User) {
    return this.wallet.myTopUpRequests(user);
  }

  @Roles('admin')
  @Get('admin/topup-requests')
  adminRequests(@Query('status') status?: string) {
    return this.wallet.adminTopUpRequests(status === 'approved' || status === 'rejected' ? status : 'pending');
  }

  @Roles('admin')
  @Post('admin/topup-requests/:id/approve')
  @HttpCode(204)
  async approve(@Param('id', new ParseUUIDPipe()) id: string, @Body() dto: ApproveDto) {
    const userId = await this.wallet.approveTopUp(id, dto.amount);
    // A subscription waiting for balance renews the moment the money arrives.
    await this.subscriptions.tick(new Date(), userId);
  }

  @Roles('admin')
  @Post('admin/topup-requests/:id/reject')
  @HttpCode(204)
  async reject(@Param('id', new ParseUUIDPipe()) id: string, @Body() dto: RejectDto) {
    await this.wallet.rejectTopUp(id, dto.reason);
  }
}
