import { Body, Controller, Get, Global, Headers, HttpCode, Module, Post } from '@nestjs/common';
import { IsString, MaxLength, MinLength } from 'class-validator';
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
}

@Global()
@Module({
  controllers: [LicenseController],
  providers: [LicenseService, { provide: LICENSE_ISSUER, useValue: LICENSE_ISSUER_DEFAULT }],
  exports: [LicenseService],
})
export class LicenseModule {}
