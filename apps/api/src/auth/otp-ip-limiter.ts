import { Injectable } from '@nestjs/common';
import { RateLimiter } from '../common/rate-limiter';
import { OTP_IP_MAX_PER_HOUR } from './auth.constants';

/** Per-IP cap on code requests, to slow down SMS pumping across many numbers. */
@Injectable()
export class OtpIpLimiter extends RateLimiter {
  constructor() {
    super(OTP_IP_MAX_PER_HOUR, 60 * 60 * 1000);
  }
}
