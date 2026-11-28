import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { ClientApp } from '@be3li/shared';
import { AppModule } from '../src/app.module';
import { setupApp } from '../src/app.setup';
import { OtpIpLimiter } from '../src/auth/otp-ip-limiter';
import { PAYMENT_PROVIDER, type PaymentProvider } from '../src/payments/payment.provider';
import { PrismaService } from '../src/prisma/prisma.service';
import { IntegrationsService } from '../src/integrations/integrations.service';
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

/** A gateway the tests control: it records every charge and refund, and can be told to decline. */
export class FakePayments implements PaymentProvider {
  readonly name = 'fake';
  charges: { amount: string; currency: string; reference: string; ref: string }[] = [];
  refunds: { chargeRef: string; amount: string }[] = [];
  declineNext = false;
  async charge(input: { amount: string; currency: string; reference: string }) {
    if (this.declineNext) {
      this.declineNext = false;
      return { ok: false as const, reason: 'Card declined' };
    }
    const ref = `ch_${this.charges.length + 1}`;
    this.charges.push({ ...input, ref });
    return { ok: true as const, ref };
  }
  async refund(input: { chargeRef: string; amount: string }) {
    this.refunds.push({ chargeRef: input.chargeRef, amount: input.amount });
    return { ref: `re_${this.refunds.length}` };
  }
}

export async function createTestApp() {
  const sms = new FakeSms();
  const payments = new FakePayments();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(SMS_PROVIDER)
    .useValue(sms)
    .overrideProvider(PAYMENT_PROVIDER)
    .useValue(payments)
    .compile();
  const app: INestApplication = moduleRef.createNestApplication();
  setupApp(app);
  await app.init();
  const prisma = app.get(PrismaService);
  const http = () => request(app.getHttpServer());

  async function resetDb() {
    await prisma.$executeRawUnsafe('TRUNCATE users, otp_codes, sessions, settings, uploads, seller_applications, categories, notifications, listings, listing_media, favorites, addresses, cart_items, orders, order_items, payments, order_events, courier_profiles, deliveries, wallet_transactions, subscription_plans, subscriptions, subscription_payments, conversations, messages, reviews, reports, banners, topup_requests, delivery_companies, integrations, device_tokens CASCADE');
    // The tests exercise card payments through the fake gateway; the real default is transfer-only.
    await prisma.setting.create({ data: { key: 'card_payments_enabled', value: true } });
    app.get(IntegrationsService).forget();
    sms.sent = [];
    payments.charges = [];
    payments.refunds = [];
    payments.declineNext = false;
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

  return { app, prisma, sms, payments, http, resetDb, signIn, user };
}

export type TestApp = Awaited<ReturnType<typeof createTestApp>>;
