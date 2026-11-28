import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import type { User } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsLatitude, IsLongitude, IsOptional, IsString, IsUUID, Length, Matches, MaxLength } from 'class-validator';
import type { DeliveryStatus } from '@be3li/shared';
import { CurrentUser, Roles } from '../auth/decorators';
import { DeliveriesService } from './deliveries.service';

const trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
const uuid = () => new ParseUUIDPipe();

class AvailabilityDto {
  @IsBoolean()
  available!: boolean;
}

class LocationDto {
  @IsLatitude()
  lat!: number;

  @IsLongitude()
  lng!: number;
}

class DeliverDto {
  @IsString() @Matches(/^\d{4}$/)
  code!: string;

  @IsUUID()
  proofUploadId!: string;
}

class CourierDto {
  @IsString() @MaxLength(32)
  phone!: string;

  @IsString() @trim() @Length(2, 60)
  name!: string;

  @IsOptional() @IsString() @trim() @MaxLength(80)
  companyName?: string;

  @IsString() @trim() @Length(2, 40)
  vehicleType!: string;

  @IsString() @trim() @Length(2, 20)
  vehiclePlate!: string;

  @IsUUID()
  idDocumentId!: string;

  @IsUUID()
  licenseDocumentId!: string;
}

class AssignDto {
  @IsUUID()
  courierId!: string;
}

class ListDto {
  @IsOptional() @IsIn(['open', 'unassigned', 'offered', 'accepted', 'picked_up', 'at_warehouse', 'out_for_delivery', 'delivered', 'cancelled'])
  status?: DeliveryStatus | 'open';
}

/** The courier app. Every route here is for couriers only. */
@Roles('courier')
@Controller('courier')
export class CourierController {
  constructor(private readonly deliveries: DeliveriesService) {}

  @Get('home')
  home(@CurrentUser() courier: User) {
    return this.deliveries.home(courier);
  }

  @Post('availability')
  @HttpCode(200)
  availability(@CurrentUser() courier: User, @Body() dto: AvailabilityDto) {
    return this.deliveries.setAvailable(courier, dto.available);
  }

  @Post('location')
  @HttpCode(204)
  async location(@CurrentUser() courier: User, @Body() dto: LocationDto) {
    await this.deliveries.setLocation(courier, dto.lat, dto.lng);
  }

  @Post('tasks/:id/accept')
  @HttpCode(200)
  accept(@CurrentUser() courier: User, @Param('id', uuid()) id: string) {
    return this.deliveries.accept(courier, id);
  }

  @Post('tasks/:id/reject')
  @HttpCode(204)
  async reject(@CurrentUser() courier: User, @Param('id', uuid()) id: string) {
    await this.deliveries.reject(courier, id);
  }

  @Post('tasks/:id/picked-up')
  @HttpCode(200)
  pickedUp(@CurrentUser() courier: User, @Param('id', uuid()) id: string) {
    return this.deliveries.pickedUp(courier, id);
  }

  @Post('tasks/:id/out-for-delivery')
  @HttpCode(200)
  onTheWay(@CurrentUser() courier: User, @Param('id', uuid()) id: string) {
    return this.deliveries.onTheWay(courier, id);
  }

  @Post('tasks/:id/deliver')
  @HttpCode(200)
  deliver(@CurrentUser() courier: User, @Param('id', uuid()) id: string, @Body() dto: DeliverDto) {
    return this.deliveries.deliver(courier, id, dto);
  }
}

@Controller()
export class DeliveriesController {
  constructor(private readonly deliveries: DeliveriesService) {}

  /** For the buyer of the order: courier, confirmation code, live position. */
  @Get('orders/:id/delivery')
  forBuyer(@CurrentUser() user: User, @Param('id', uuid()) id: string) {
    return this.deliveries.forBuyer(user, id);
  }

  @Roles('admin')
  @Get('admin/couriers')
  couriers() {
    return this.deliveries.listCouriers();
  }

  @Roles('admin')
  @Post('admin/couriers')
  createCourier(@CurrentUser() admin: User, @Body() dto: CourierDto) {
    return this.deliveries.createCourier(admin, dto);
  }

  @Roles('admin')
  @Post('admin/couriers/:id/settle')
  @HttpCode(200)
  settle(@Param('id', uuid()) id: string) {
    return this.deliveries.settle(id);
  }

  @Roles('admin')
  @Get('admin/deliveries')
  list(@Query() query: ListDto) {
    return this.deliveries.listDeliveries(query.status);
  }

  @Roles('admin')
  @Post('admin/deliveries/:id/assign')
  @HttpCode(200)
  assign(@Param('id', uuid()) id: string, @Body() dto: AssignDto) {
    return this.deliveries.assign(id, dto.courierId);
  }
}
