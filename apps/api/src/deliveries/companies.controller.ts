import { Body, Controller, Delete, Get, Headers, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import type { User } from '@prisma/client';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsOptional, IsString, IsUUID, Length, MaxLength } from 'class-validator';
import type { DeliveryStatus, PartnerStatus } from '@be3li/shared';
import { CurrentUser, Public, Roles } from '../auth/decorators';
import { CompaniesService } from './companies.service';

const trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
const STATUSES = ['open', 'unassigned', 'offered', 'accepted', 'picked_up', 'at_warehouse', 'out_for_delivery', 'delivered', 'cancelled'];

class CompanyDto {
  @IsOptional() @IsString() @trim() @Length(2, 60)
  name?: string;

  @IsOptional() @IsString() @trim() @MaxLength(20)
  contactPhone?: string;

  @IsOptional() @IsString() @trim() @MaxLength(20)
  dispatcherPhone?: string;

  @IsOptional() @IsIn(['app', 'api'])
  mode?: 'app' | 'api';

  @IsOptional() @IsArray() @ArrayMaxSize(12) @IsString({ each: true })
  governorates?: string[];

  @IsOptional() @IsBoolean()
  autoAssign?: boolean;

  @IsOptional() @IsBoolean()
  autoSameDay?: boolean;

  @IsOptional() @IsString() @trim() @MaxLength(300)
  webhookUrl?: string;

  @IsOptional() @IsString() @trim() @MaxLength(200)
  warehouseAddress?: string;

  @IsOptional() @IsBoolean()
  isActive?: boolean;
}

class DispatcherDto {
  @IsString() @trim() @MaxLength(20)
  phone!: string;

  @IsOptional() @IsString() @trim() @MaxLength(60)
  name?: string;
}

class AssignCompanyDto {
  @IsUUID()
  companyId!: string;
}

class DriverKindDto {
  @IsIn(['pickup', 'delivery', 'both'])
  driverKind!: 'pickup' | 'delivery' | 'both';
}

class WarehouseDto {
  @IsString() @trim() @MaxLength(200)
  warehouseAddress!: string;
}

class AssignCourierDto {
  @IsUUID()
  courierId!: string;
}

class DriverDto {
  @IsString() @trim() @MaxLength(20)
  phone!: string;

  @IsString() @trim() @Length(2, 60)
  name!: string;

  @IsString() @trim() @Length(2, 40)
  vehicleType!: string;

  @IsString() @trim() @Length(2, 20)
  vehiclePlate!: string;

  @IsOptional() @IsIn(['pickup', 'delivery', 'both'])
  driverKind?: 'pickup' | 'delivery' | 'both';

  @IsUUID()
  idDocumentId!: string;

  @IsUUID()
  licenseDocumentId!: string;
}

class PartnerStatusDto {
  @IsIn(['accepted', 'rejected', 'picked_up', 'out_for_delivery', 'delivered'])
  status!: PartnerStatus;

  @IsOptional() @IsString() @MaxLength(10)
  code?: string;

  @IsOptional() @IsString() @MaxLength(60)
  driverName?: string;

  @IsOptional() @IsString() @MaxLength(20)
  driverPhone?: string;
}

const status = (value?: string) => (value && STATUSES.includes(value) ? (value as DeliveryStatus | 'open') : undefined);

@Controller()
export class CompaniesController {
  constructor(private readonly companies: CompaniesService) {}

  // ---- the admin team ----

  @Roles('admin')
  @Get('admin/delivery-companies')
  list() {
    return this.companies.list();
  }

  @Roles('admin')
  @Post('admin/delivery-companies')
  create(@Body() dto: CompanyDto) {
    return this.companies.create(dto as never);
  }

  @Roles('admin')
  @Patch('admin/delivery-companies/:id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CompanyDto) {
    return this.companies.update(id, dto as never);
  }

  @Roles('admin')
  @Post('admin/delivery-companies/:id/dispatchers')
  @HttpCode(200)
  addDispatcher(@Param('id', ParseUUIDPipe) id: string, @Body() dto: DispatcherDto) {
    return this.companies.addDispatcher(id, dto);
  }

  @Roles('admin')
  @Delete('admin/delivery-companies/:id/dispatchers/:userId')
  removeDispatcher(@Param('id', ParseUUIDPipe) id: string, @Param('userId', ParseUUIDPipe) userId: string) {
    return this.companies.removeDispatcher(id, userId);
  }

  @Roles('admin')
  @Post('admin/delivery-companies/:id/api-key')
  @HttpCode(200)
  rotateKey(@Param('id', ParseUUIDPipe) id: string) {
    return this.companies.rotateKey(id);
  }

  @Roles('admin')
  @Post('admin/delivery-companies/:id/settle')
  @HttpCode(200)
  settle(@Param('id', ParseUUIDPipe) id: string) {
    return this.companies.settle(id);
  }

  @Roles('admin')
  @Post('admin/deliveries/:id/assign-company')
  @HttpCode(200)
  assign(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AssignCompanyDto) {
    return this.companies.assign(id, dto.companyId);
  }

  // ---- the company's dispatcher ----

  @Roles('dispatcher')
  @Get('company')
  mine(@CurrentUser() user: User) {
    return this.companies.mine(user);
  }

  @Roles('dispatcher')
  @Get('company/deliveries')
  deliveries(@CurrentUser() user: User, @Query('status') value?: string) {
    return this.companies.myDeliveries(user, status(value));
  }

  @Roles('dispatcher')
  @Get('company/couriers')
  couriers(@CurrentUser() user: User) {
    return this.companies.myCouriers(user);
  }

  @Roles('dispatcher')
  @Post('company/couriers')
  addCourier(@CurrentUser() user: User, @Body() dto: DriverDto) {
    return this.companies.addCourier(user, dto);
  }

  @Roles('dispatcher')
  @Post('company/deliveries/:id/assign')
  @HttpCode(200)
  assignToCourier(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AssignCourierDto) {
    return this.companies.assignToCourier(user, id, dto.courierId);
  }

  @Roles('dispatcher')
  @Post('company/deliveries/:id/receive')
  @HttpCode(200)
  receive(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.companies.receiveAtWarehouse(user, id);
  }

  @Roles('dispatcher')
  @Post('company/couriers/:id/kind')
  @HttpCode(200)
  setDriverKind(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DriverKindDto) {
    return this.companies.setDriverKind(user, id, dto.driverKind);
  }

  @Roles('dispatcher')
  @Post('company/warehouse')
  @HttpCode(200)
  setWarehouse(@CurrentUser() user: User, @Body() dto: WarehouseDto) {
    return this.companies.setWarehouse(user, dto.warehouseAddress);
  }

  // ---- partner API: a company's own system, identified by its key ----

  @Public()
  @Get('partner/deliveries')
  async partnerList(@Headers('x-api-key') key: string | undefined, @Query('status') value?: string) {
    return this.companies.partnerList(await this.companies.byApiKey(key), status(value));
  }

  @Public()
  @Post('partner/deliveries/:id/status')
  @HttpCode(200)
  async partnerStatus(@Headers('x-api-key') key: string | undefined, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PartnerStatusDto) {
    return this.companies.partnerStatus(await this.companies.byApiKey(key), id, dto);
  }
}
