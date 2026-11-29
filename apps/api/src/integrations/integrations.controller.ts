import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import type { IntegrationKind } from '@be3li/shared';
import { DemoLocked, Roles } from '../auth/decorators';
import { ApiError } from '../common/api-error';
import { IntegrationsService } from './integrations.service';

class TestDto {
  @IsOptional() @IsString() @MaxLength(32)
  phone?: string;
}

const kindOf = (value: string): IntegrationKind => {
  if (value !== 'sms' && value !== 'push' && value !== 'storage') throw new ApiError(404, 'not_found', 'Unknown integration');
  return value;
};

/** The panel's «الربط والخدمات» page. Admins only; secrets go in and never come out. */
@Roles('admin')
@Controller('admin/integrations')
export class IntegrationsController {
  constructor(private readonly integrations: IntegrationsService) {}

  @Get()
  view() {
    return this.integrations.view();
  }

  @DemoLocked()
  @Post(':kind')
  @HttpCode(200)
  save(@Param('kind') kind: string, @Body() body: Record<string, unknown>) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiError(400, 'integration_invalid', 'Send the settings as an object');
    // The service takes only the fields it knows, each checked for its type.
    return this.integrations.save(kindOf(kind), body);
  }

  @DemoLocked()
  @Post(':kind/test')
  @HttpCode(200)
  test(@Param('kind') kind: string, @Body() dto: TestDto) {
    return this.integrations.test(kindOf(kind), dto);
  }
}
