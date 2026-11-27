import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { ApiError } from '../common/api-error';
import { AuthService } from './auth.service';
import { Public } from './decorators';
import { OtpIpLimiter } from './otp-ip-limiter';
import { RefreshDto, RequestOtpDto, VerifyOtpDto } from './dto';

@Public()
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly ipLimiter: OtpIpLimiter,
  ) {}

  @Post('otp/request')
  @HttpCode(200)
  requestOtp(@Body() dto: RequestOtpDto, @Req() req: Request) {
    if (!this.ipLimiter.take(req.ip ?? 'unknown')) {
      throw new ApiError(429, 'otp_rate_limited', 'Too many code requests', { retryAfterSeconds: 3600 });
    }
    return this.auth.requestOtp(dto.phone);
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
