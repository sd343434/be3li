import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { ClientApp } from '@be3li/shared';
import { AppModule } from '../src/app.module';
import { setupApp } from '../src/app.setup';
import { OtpIpLimiter } from '../src/auth/otp-ip-limiter';
import { PrismaService } from '../src/prisma/prisma.service';
import { SMS_PROVIDER, type SmsProvider } from '../src/sms/sms.provider';

/** Captures outgoing texts so tests can read the code a real user would get. */
export class FakeSms implements SmsProvider {
  sent: { phone: string; text: string }[] = [];
  async send(phone: string, text: string) {
    this.sent.push({ phone, text });
  }
  lastCode(phone: string): string {
    const message = [...this.sent].reverse().find((m) => m.phone === phone);
    const code = message?.text.match(/\d{6}/)?.[0];
    if (!code) throw new Error(`No code sent to ${phone}`);
    return code;
  }
}

export async function createTestApp() {
  const sms = new FakeSms();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(SMS_PROVIDER)
    .useValue(sms)
    .compile();
  const app: INestApplication = moduleRef.createNestApplication();
  setupApp(app);
  await app.init();
  const prisma = app.get(PrismaService);
  const http = () => request(app.getHttpServer());

  async function resetDb() {
    await prisma.$executeRawUnsafe('TRUNCATE users, otp_codes, sessions, settings, uploads, seller_applications, categories, notifications, listings, listing_media, favorites CASCADE');
    sms.sent = [];
    app.get(OtpIpLimiter).reset();
  }

  /** Full sign-in through the public endpoints. */
  async function signIn(phone: string, clientApp: ClientApp = 'mobile') {
    const requested = await http().post('/auth/otp/request').send({ phone }).expect(200);
    // The API answers with the normalised number, which is where the text went.
    const code = sms.lastCode(requested.body.phone);
    return http().post('/auth/otp/verify').send({ phone, code, app: clientApp });
  }

  /** Signs in and returns the pieces most tests need. */
  async function user(phone: string, clientApp: ClientApp = 'mobile') {
    const { body } = await signIn(phone, clientApp);
    return { token: body.accessToken as string, id: body.user.id as string, auth: { Authorization: `Bearer ${body.accessToken}` } };
  }

  return { app, prisma, sms, http, resetDb, signIn, user };
}

export type TestApp = Awaited<ReturnType<typeof createTestApp>>;
