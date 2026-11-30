import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes } from 'node:crypto';
import type { Role, User } from '@prisma/client';
import type { AuthResult, AuthTokens, ClientApp, DemoAccess, DemoAccountKind, Locale } from '@be3li/shared';
import { ApiError } from '../common/api-error';
import { normalizePhone, toAsciiDigits } from '../common/phone';
import { ENV, type Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { toUserDto } from '../users/user.dto';
import { ACCESS_TOKEN_TTL_SECONDS, REFRESH_TOKEN_TTL_DAYS } from './auth.constants';
import { OtpService } from './otp.service';

export interface AccessTokenPayload {
  sub: string;
  sid: string;
}

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** Which accounts each app lets in. */
const admits = (app: ClientApp, role: Role): boolean =>
  app === 'admin'
    ? // The panel also admits a delivery company's dispatcher, who sees only the company's pages.
      role === 'admin' || role === 'dispatcher'
    : app === 'courier'
      ? role === 'courier'
      : role !== 'courier' && role !== 'dispatcher';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly otp: OtpService,
    private readonly jwt: JwtService,
    private readonly settings: SettingsService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async parsePhone(input: string): Promise<string> {
    const phone = normalizePhone(input, await this.settings.phoneRegion());
    if (!phone) throw new ApiError(400, 'phone_invalid', 'Invalid phone number');
    return phone;
  }

  async requestOtp(rawPhone: string) {
    return this.otp.request(await this.parsePhone(rawPhone));
  }

  /**
   * The public demo's sign-in screens offer its accounts for one-tap entry:
   * the first demo number of each kind that this app lets in, with the fixed code.
   */
  async demoAccess(app: ClientApp): Promise<DemoAccess> {
    const demo = this.env.demo;
    if (!demo?.showAccounts) return { code: null, accounts: [] };
    const users = await this.prisma.user.findMany({
      where: { phone: { in: demo.phones }, isActive: true },
      select: { phone: true, name: true, role: true, sellerStatus: true },
    });
    const accounts: DemoAccess['accounts'] = [];
    for (const phone of demo.phones) {
      const user = users.find((u) => u.phone === phone);
      if (!user || !admits(app, user.role)) continue;
      const kind: DemoAccountKind =
        user.role === 'buyer' || user.role === 'seller' ? (user.sellerStatus === 'approved' ? 'seller' : 'buyer') : user.role;
      // The admin can use the shop too, but that is not what a visitor opens the shop to see.
      if (kind === 'admin' && app !== 'admin') continue;
      if (!accounts.some((a) => a.kind === kind)) accounts.push({ kind, phone, name: user.name });
    }
    return { code: demo.code, accounts };
  }

  async verifyOtp(input: {
    phone: string;
    code: string;
    app: ClientApp;
    locale?: Locale;
  }): Promise<AuthResult> {
    const phone = await this.parsePhone(input.phone);
    await this.otp.verify(phone, toAsciiDigits(input.code));

    const user = await this.resolveUser(phone, input.app, input.locale);
    const tokens = await this.createSession(user.id, input.app);
    return { ...tokens, user: toUserDto(user) };
  }

  /**
   * Buyers register themselves on first sign-in. Courier accounts are created
   * by the admin team only, and the admin panel admits admins only.
   */
  private async resolveUser(phone: string, app: ClientApp, locale?: Locale): Promise<User> {
    let user = await this.prisma.user.findUnique({ where: { phone } });
    const bootstrapAdmin = this.env.adminPhones.includes(phone);

    if (!user) {
      if (bootstrapAdmin) {
        user = await this.upsertUser(phone, { role: 'admin', locale });
      } else if (app === 'mobile' || app === 'web') {
        user = await this.upsertUser(phone, { role: 'buyer', locale });
      } else {
        throw new ApiError(403, 'wrong_app', 'This account cannot sign in from this app');
      }
    } else if (bootstrapAdmin && user.role !== 'admin') {
      user = await this.prisma.user.update({ where: { id: user.id }, data: { role: 'admin' } });
    }

    if (!user.isActive) throw new ApiError(403, 'account_disabled', 'Account disabled');

    if (!admits(app, user.role)) throw new ApiError(403, 'wrong_app', 'This account cannot sign in from this app');

    return user;
  }

  /** Upsert so two simultaneous first sign-ins for one phone cannot collide. */
  private upsertUser(phone: string, data: { role: 'buyer' | 'admin'; locale?: Locale }) {
    return this.prisma.user.upsert({
      where: { phone },
      create: { phone, role: data.role, locale: data.locale ?? 'ar' },
      update: {},
    });
  }

  private async createSession(userId: string, app: ClientApp): Promise<AuthTokens> {
    const refreshToken = randomBytes(32).toString('base64url');
    const session = await this.prisma.session.create({
      data: {
        userId,
        app,
        refreshTokenHash: hashToken(refreshToken),
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000),
      },
    });
    return this.issue(userId, session.id, refreshToken);
  }

  private async issue(userId: string, sessionId: string, refreshToken: string): Promise<AuthTokens> {
    const payload: AccessTokenPayload = { sub: userId, sid: sessionId };
    const accessToken = await this.jwt.signAsync(payload, { expiresIn: ACCESS_TOKEN_TTL_SECONDS });
    return { accessToken, refreshToken, expiresIn: ACCESS_TOKEN_TTL_SECONDS };
  }

  /** Refresh tokens are single-use: each refresh swaps in a new one. */
  async refresh(refreshToken: string): Promise<AuthTokens> {
    const expired = () => new ApiError(401, 'session_expired', 'Session expired');
    const session = await this.prisma.session.findUnique({
      where: { refreshTokenHash: hashToken(refreshToken) },
      include: { user: true },
    });
    if (!session || session.revokedAt || session.expiresAt <= new Date()) throw expired();
    if (!session.user.isActive) throw new ApiError(403, 'account_disabled', 'Account disabled');

    const next = randomBytes(32).toString('base64url');
    const rotated = await this.prisma.session.updateMany({
      where: { id: session.id, refreshTokenHash: session.refreshTokenHash, revokedAt: null },
      data: {
        refreshTokenHash: hashToken(next),
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000),
      },
    });
    if (rotated.count === 0) throw expired();
    return this.issue(session.userId, session.id, next);
  }

  async logout(refreshToken: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { refreshTokenHash: hashToken(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /** Resolves an access token to its live user, or throws 401. */
  async authenticate(accessToken: string): Promise<User> {
    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(accessToken);
    } catch {
      throw new ApiError(401, 'unauthorized', 'Invalid or expired token');
    }
    // Checking the session row makes logout and suspension take effect at once.
    const session = await this.prisma.session.findUnique({
      where: { id: payload.sid },
      include: { user: true },
    });
    if (!session || session.revokedAt || session.userId !== payload.sub) {
      throw new ApiError(401, 'unauthorized', 'Session ended');
    }
    if (!session.user.isActive) throw new ApiError(403, 'account_disabled', 'Account disabled');
    return session.user;
  }
}
