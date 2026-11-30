import { Body, Controller, Get, HttpCode, Inject, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { ApiError } from '../common/api-error';
import { ENV, type Env } from '../config/env';
import { AuthService } from './auth.service';
import { LicenseFree, Public } from './decorators';
import { OtpIpLimiter } from './otp-ip-limiter';
import { DemoAccessDto, RefreshDto, RequestOtpDto, VerifyOtpDto } from './dto';

@Public()
@LicenseFree()
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly ipLimiter: OtpIpLimiter,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Post('otp/request')
  @HttpCode(200)
  requestOtp(@Body() dto: RequestOtpDto, @Req() req: Request) {
    // Demo visitors share a handful of numbers and send no messages: nothing to limit.
    if (!this.env.demo && !this.ipLimiter.take(req.ip ?? 'unknown')) {
      throw new ApiError(429, 'otp_rate_limited', 'Too many code requests', { retryAfterSeconds: 3600 });
    }
    return this.auth.requestOtp(dto.phone);
  }

  @Get('demo')
  demoAccess(@Query() dto: DemoAccessDto) {
    return this.auth.demoAccess(dto.app);
  }

  @Post('otp/verify')
  @HttpCode(200)
  verifyOtp(@Body() dto: VerifyOtpDto) {
    return this.auth.verifyOtp(dto);
  }

  @Post('refresh')
  @HttpCode(200)
  refresh(@Body() dto: RefreshDto) {
    return this.auth.refresh(dto.refreshToken);
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Body() dto: RefreshDto) {
    await this.auth.logout(dto.refreshToken);
  }
}
