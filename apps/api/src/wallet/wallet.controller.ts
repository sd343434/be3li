import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import type { User } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsNumber, IsString, Length } from 'class-validator';
import { CurrentUser, Roles } from '../auth/decorators';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';
import { WalletService } from './wallet.service';

class TopUpDto {
  @IsNumber()
  amount!: number;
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
}
