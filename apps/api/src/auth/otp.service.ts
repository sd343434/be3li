import { Inject, Injectable } from '@nestjs/common';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import type { OtpRequestResult } from '@be3li/shared';
import { ApiError } from '../common/api-error';
import { ENV, type Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { SMS_PROVIDER, type SmsProvider } from '../sms/sms.provider';
import {
  OTP_LENGTH,
  OTP_MAX_ATTEMPTS,
  OTP_MAX_PER_HOUR,
  OTP_RESEND_SECONDS,
  OTP_TTL_SECONDS,
} from './auth.constants';

@Injectable()
export class OtpService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
    @Inject(SMS_PROVIDER) private readonly sms: SmsProvider,
  ) {}

  /** Codes are stored hashed; the pepper keeps a DB leak from revealing them. */
  private hash(phone: string, code: string): string {
    return createHmac('sha256', this.env.otpPepper).update(`${phone}:${code}`).digest('hex');
  }

  async request(phone: string, now = new Date()): Promise<OtpRequestResult> {
    if (this.env.demo) {
      // The demo: no message is sent to anyone. Its fixed numbers sign in with the fixed code, as often as visitors like.
      if (!this.env.demo.phones.includes(phone)) throw new ApiError(403, 'demo_restricted', 'The demo works with its demo numbers only');
      return { phone, expiresInSeconds: OTP_TTL_SECONDS, resendInSeconds: 0 };
    }
    const hourAgo = new Date(now.getTime() - 60 * 60 * 1000);
    const recent = await this.prisma.otpCode.findMany({
      where: { phone, createdAt: { gt: hourAgo } },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });

    const last = recent[0];
    if (last) {
      const waited = (now.getTime() - last.createdAt.getTime()) / 1000;
      if (waited < OTP_RESEND_SECONDS) {
        throw this.rateLimited(Math.ceil(OTP_RESEND_SECONDS - waited));
      }
    }
    if (recent.length >= OTP_MAX_PER_HOUR) {
      const oldest = recent[recent.length - 1].createdAt;
      throw this.rateLimited(Math.ceil((oldest.getTime() + 60 * 60 * 1000 - now.getTime()) / 1000));
    }

    const code = String(randomInt(0, 10 ** OTP_LENGTH)).padStart(OTP_LENGTH, '0');

    // Only the newest code is ever valid.
    await this.prisma.$transaction([
      this.prisma.otpCode.updateMany({
        where: { phone, consumedAt: null },
        data: { consumedAt: now },
      }),
      this.prisma.otpCode.create({
        data: {
          phone,
          codeHash: this.hash(phone, code),
          createdAt: now,
          expiresAt: new Date(now.getTime() + OTP_TTL_SECONDS * 1000),
        },
      }),
    ]);

    await this.sms.send(phone, `رمز التحقق في بيعلي: ${code}\nbe3li code: ${code}`);

    return {
      phone,
      expiresInSeconds: OTP_TTL_SECONDS,
      resendInSeconds: OTP_RESEND_SECONDS,
      ...(this.env.otpDevEcho ? { devCode: code } : {}),
    };
  }

  /** Throws unless `code` is the current valid code; a code works exactly once. */
  async verify(phone: string, code: string, now = new Date()): Promise<void> {
    if (this.env.demo) {
      if (!this.env.demo.phones.includes(phone) || code !== this.env.demo.code) throw new ApiError(400, 'otp_invalid', 'Invalid or expired code');
      return;
    }
    const otp = await this.prisma.otpCode.findFirst({
      where: { phone, consumedAt: null, expiresAt: { gt: now } },
      orderBy: { createdAt: 'desc' },
    });
    if (!otp) throw new ApiError(400, 'otp_invalid', 'Invalid or expired code');

    // Count the attempt before comparing, atomically, so parallel guesses
    // cannot exceed the attempt limit.
    const counted = await this.prisma.otpCode.updateMany({
      where: { id: otp.id, consumedAt: null, attempts: { lt: OTP_MAX_ATTEMPTS } },
      data: { attempts: { increment: 1 } },
    });
    if (counted.count === 0) {
      throw new ApiError(400, 'otp_too_many_attempts', 'Too many attempts; request a new code');
    }

    const expected = Buffer.from(otp.codeHash, 'hex');
    const actual = Buffer.from(this.hash(phone, code), 'hex');
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      throw new ApiError(400, 'otp_invalid', 'Invalid or expired code');
    }

    const consumed = await this.prisma.otpCode.updateMany({
      where: { id: otp.id, consumedAt: null },
      data: { consumedAt: now },
    });
    if (consumed.count === 0) throw new ApiError(400, 'otp_invalid', 'Invalid or expired code');
  }

  private rateLimited(retryAfterSeconds: number): ApiError {
    return new ApiError(429, 'otp_rate_limited', 'Too many code requests', { retryAfterSeconds });
  }
}
