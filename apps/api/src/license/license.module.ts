import { Body, Controller, Get, Global, Headers, HttpCode, Module, Post } from '@nestjs/common';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { LicenseFree, Public, Roles } from '../auth/decorators';
import { LICENSE_ISSUER, LICENSE_ISSUER_DEFAULT } from './issuer';
import { LicenseService } from './license.service';

class ActivateDto {
  @IsString()
  @MinLength(8)
  @MaxLength(64)
  code!: string;

  @IsString()
  @MaxLength(253)
  domain!: string;
}

class CustomizationDto {
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MinLength(10)
  @MaxLength(4000)
  details!: string;

  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.replace(/[\s()-]/g, '') : value))
  @Matches(/^\+?[0-9]{8,15}$/)
  whatsapp!: string;
}

@LicenseFree()
@Controller()
export class LicenseController {
  constructor(private readonly license: LicenseService) {}

  /** Whether this copy needs activating, as seen from the caller's site. */
  @Public()
  @Get('license')
  status(@Headers('origin') origin?: string) {
    return this.license.status(origin);
  }

  @Roles('admin')
  @Post('admin/license')
  @HttpCode(200)
  activate(@Body() dto: ActivateDto, @Headers('origin') origin?: string) {
    return this.license.activate(dto.code, dto.domain, origin);
  }

  /** A sold or rented copy's admin asks the seller for an addition. */
  @Roles('admin')
  @Post('admin/license/customization')
  @HttpCode(204)
  async customization(@Body() dto: CustomizationDto) {
    await this.license.requestCustomization(dto.details, dto.whatsapp);
  }
}

@Global()
@Module({
  controllers: [LicenseController],
  providers: [LicenseService, { provide: LICENSE_ISSUER, useValue: LICENSE_ISSUER_DEFAULT }],
  exports: [LicenseService],
})
export class LicenseModule {}
