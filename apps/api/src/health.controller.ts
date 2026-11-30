import { Controller, Get } from '@nestjs/common';
import { LicenseFree, Public } from './auth/decorators';
import { PrismaService } from './prisma/prisma.service';

@Public()
@LicenseFree()
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async check() {
    await this.prisma.$queryRaw`SELECT 1`;
    return { status: 'ok' };
  }
}
