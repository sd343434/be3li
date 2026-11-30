import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import type { User } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import type { OrderStatus } from '@be3li/shared';
import { CurrentUser, Roles } from '../auth/decorators';
import { OrdersService } from './orders.service';

const trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

class AddressDto {
  @IsString() @trim() @Length(2, 40)
  label!: string;

  // Checked against the platform's regions by the service.
  @IsString() @Length(1, 40)
  governorate!: string;

  @IsString() @trim() @Length(2, 60)
  city!: string;

  @IsString() @trim() @Length(5, 200)
  details!: string;

  @IsString() @MaxLength(32)
  phone!: string;

  @IsLatitude()
  lat!: number;

  @IsLongitude()
  lng!: number;
}

class ItemDto {
  @IsUUID()
  listingId!: string;

  @IsInt() @Min(1) @Max(1000)
  quantity!: number;
}

class CheckoutDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => ItemDto)
  items!: ItemDto[];

  @IsUUID()
  addressId!: string;

  @IsOptional() @IsIn(['same_day', 'next_day'])
  deliverySpeed?: 'same_day' | 'next_day';
}

class PayDto {
  @IsOptional() @IsIn(['card', 'wallet'])
  method?: 'card' | 'wallet';
}

class QuantityDto {
  @IsInt() @Min(1) @Max(1000)
  quantity!: number;
}

class ReasonDto {
  @IsString() @trim() @Length(5, 500)
  reason!: string;
}

class AdvanceDto {
  @IsIn(['picked_up', 'out_for_delivery', 'delivered'])
  status!: 'picked_up' | 'out_for_delivery' | 'delivered';
}

class ResolveDto extends ReasonDto {
  @IsIn(['completed', 'returned', 'cancelled'])
  outcome!: 'completed' | 'returned' | 'cancelled';
}

const STATUSES = ['pending_deposit', 'deposit_paid', 'seller_confirmed', 'picked_up', 'out_for_delivery', 'delivered', 'completed', 'cancelled', 'returned', 'issues'];

class AdminListDto {
  @IsOptional() @IsIn(STATUSES)
  status?: OrderStatus | 'issues';

  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page?: number;
}

const uuid = () => new ParseUUIDPipe();

@Controller()
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get('addresses')
  addresses(@CurrentUser() user: User) {
    return this.orders.listAddresses(user);
  }

  @Post('addresses')
  createAddress(@CurrentUser() user: User, @Body() dto: AddressDto) {
    return this.orders.createAddress(user, dto);
  }

  @Delete('addresses/:id')
  @HttpCode(204)
  async removeAddress(@CurrentUser() user: User, @Param('id', uuid()) id: string) {
    await this.orders.removeAddress(user, id);
  }

  @Get('cart')
  cart(@CurrentUser() user: User) {
    return this.orders.cart(user);
  }

  @Put('cart/:listingId')
  @HttpCode(204)
  async setCartItem(@CurrentUser() user: User, @Param('listingId', uuid()) listingId: string, @Body() dto: QuantityDto) {
    await this.orders.setCartItem(user, listingId, dto.quantity);
  }

  @Delete('cart/:listingId')
  @HttpCode(204)
  async removeCartItem(@CurrentUser() user: User, @Param('listingId', uuid()) listingId: string) {
    await this.orders.removeCartItem(user, listingId);
  }

  @Post('checkout/quote')
  @HttpCode(200)
  quote(@CurrentUser() user: User, @Body() dto: CheckoutDto) {
    return this.orders.quote(user, dto.items, dto.addressId, dto.deliverySpeed);
  }

  @Post('orders')
  place(@CurrentUser() user: User, @Body() dto: CheckoutDto) {
    return this.orders.place(user, dto.items, dto.addressId, dto.deliverySpeed);
  }

  @Get('orders')
  mine(@CurrentUser() user: User) {
    return this.orders.mine(user);
  }

  @Roles('seller')
  @Get('seller/orders')
  selling(@CurrentUser() user: User) {
    return this.orders.selling(user);
  }

  @Get('orders/:id')
  get(@CurrentUser() user: User, @Param('id', uuid()) id: string) {
    return this.orders.get(user, id);
  }

  @Post('orders/:id/pay-deposit')
  @HttpCode(200)
  payDeposit(@CurrentUser() user: User, @Param('id', uuid()) id: string, @Body() dto: PayDto) {
    return this.orders.payDeposit(user, id, dto.method);
  }

  @Post('orders/:id/pay-remaining')
  @HttpCode(200)
  payRemaining(@CurrentUser() user: User, @Param('id', uuid()) id: string, @Body() dto: PayDto) {
    return this.orders.payRemaining(user, id, dto.method);
  }

  @Post('orders/:id/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() user: User, @Param('id', uuid()) id: string, @Body() dto: ReasonDto) {
    return this.orders.cancel(user, id, dto.reason);
  }

  @Post('orders/:id/seller-confirm')
  @HttpCode(200)
  sellerConfirm(@CurrentUser() user: User, @Param('id', uuid()) id: string) {
    return this.orders.sellerConfirm(user, id);
  }

  @Post('orders/:id/hand-over')
  @HttpCode(200)
  handOver(@CurrentUser() user: User, @Param('id', uuid()) id: string) {
    return this.orders.handOver(user, id);
  }

  @Post('orders/:id/confirm-received')
  @HttpCode(200)
  confirmReceived(@CurrentUser() user: User, @Param('id', uuid()) id: string) {
    return this.orders.confirmReceived(user, id);
  }

  @Post('orders/:id/report-issue')
  @HttpCode(200)
  reportIssue(@CurrentUser() user: User, @Param('id', uuid()) id: string, @Body() dto: ReasonDto) {
    return this.orders.reportIssue(user, id, dto.reason);
  }

  @Roles('admin')
  @Get('admin/orders')
  adminList(@CurrentUser() admin: User, @Query() query: AdminListDto) {
    return this.orders.adminList(admin, query);
  }

  @Roles('admin')
  @Post('admin/orders/:id/advance')
  @HttpCode(200)
  advance(@CurrentUser() admin: User, @Param('id', uuid()) id: string, @Body() dto: AdvanceDto) {
    return this.orders.advance(admin, id, dto.status);
  }

  @Roles('admin')
  @Post('admin/orders/:id/resolve')
  @HttpCode(200)
  resolve(@CurrentUser() admin: User, @Param('id', uuid()) id: string, @Body() dto: ResolveDto) {
    return this.orders.resolve(admin, id, dto.outcome, dto.reason);
  }
}
