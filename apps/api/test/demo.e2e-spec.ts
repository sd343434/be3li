import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { setupApp } from '../src/app.setup';
import { ENV, loadEnv } from '../src/config/env';
import { IntegrationsService } from '../src/integrations/integrations.service';
import { MockPaymentProvider } from '../src/payments/payment.provider';
import { PrismaService } from '../src/prisma/prisma.service';

const SEED_KEY = 'k'.repeat(40);
const ADMIN = '+962790000001';
const BUYER = '+962790000033';
const demoEnv = (over: Record<string, string> = {}) =>
  loadEnv({ ...process.env, NODE_ENV: 'production', OTP_DEV_ECHO: 'false', ADMIN_PHONES: ADMIN, DEMO_MODE: 'true', DEMO_OTP_CODE: '246810', DEMO_PHONES: `${ADMIN},${BUYER}`, DEMO_SEED_KEY: SEED_KEY, ...over });

describe('The public demo', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());
  const signIn = async (phone: string, client: string) => (await http().post('/auth/otp/verify').send({ phone, code: '246810', app: client }).expect(200)).body;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(ENV).useValue(demoEnv()).compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await prisma.$executeRawUnsafe('TRUNCATE users, otp_codes, sessions, settings, integrations CASCADE');
    app.get(IntegrationsService).forget();
  });

  it('needs a 6-digit code, the demo numbers and a seeding key to be switched on', () => {
    expect(() => demoEnv({ DEMO_OTP_CODE: '12' })).toThrow(/DEMO_OTP_CODE/);
    expect(() => demoEnv({ DEMO_PHONES: '' })).toThrow(/DEMO_PHONES/);
    expect(() => demoEnv({ DEMO_SEED_KEY: 'short' })).toThrow(/DEMO_SEED_KEY/);
    expect(loadEnv({ ...process.env, DEMO_MODE: 'false' }).demo).toBeUndefined();
  });

  it('signs the demo numbers in with the fixed code, again and again, and nobody else', async () => {
    // Many visitors share one number: no resend delay, no hourly limit, no code that is used up.
    for (let i = 0; i < 12; i++) {
      const asked = await http().post('/auth/otp/request').send({ phone: BUYER });
      expect(asked.status).toBe(200);
      expect(asked.body.devCode).toBeUndefined();
    }
    const first = await signIn(BUYER, 'mobile');
    const second = await signIn(BUYER, 'mobile');
    expect(first.user.id).toBe(second.user.id);
    expect(first.accessToken).not.toBe(second.accessToken);
    await http().get('/me').set({ Authorization: `Bearer ${first.accessToken}` }).expect(200);
    await http().get('/me').set({ Authorization: `Bearer ${second.accessToken}` }).expect(200);
    // No code was stored or sent.
    expect(await prisma.otpCode.count()).toBe(0);

    expect((await http().post('/auth/otp/verify').send({ phone: BUYER, code: '000000', app: 'mobile' })).body.code).toBe('otp_invalid');
    expect((await http().post('/auth/otp/request').send({ phone: '+962790000999' })).body.code).toBe('demo_restricted');
    expect((await http().post('/auth/otp/verify').send({ phone: '+962790000999', code: '246810', app: 'mobile' })).body.code).toBe('otp_invalid');
  });

  it('locks what a shared admin account must not change', async () => {
    const admin = { Authorization: `Bearer ${(await signIn(ADMIN, 'admin')).accessToken}` };
    const buyer = await signIn(BUYER, 'mobile');

    // Integrations: readable, not changeable, not testable.
    await http().get('/admin/integrations').set(admin).expect(200);
    expect((await http().post('/admin/integrations/sms').set(admin).send({ enabled: true, url: 'https://x.example/{phone}{message}' })).body.code).toBe('demo_restricted');
    expect((await http().post('/admin/integrations/sms/test').set(admin).send({ phone: BUYER })).body.code).toBe('demo_restricted');
    // Accounts cannot be disabled or given another role.
    expect((await http().patch(`/admin/users/${buyer.user.id}`).set(admin).send({ isActive: false })).body.code).toBe('demo_restricted');
    expect((await prisma.user.findUniqueOrThrow({ where: { id: buyer.user.id } })).isActive).toBe(true);
    // Settings: where money goes is locked, the rest stays open to try.
    expect((await http().patch('/admin/settings').set(admin).send({ cliqAlias: 'MINE' })).body.code).toBe('demo_restricted');
    expect((await http().patch('/admin/settings').set(admin).send({ cardPaymentsEnabled: true })).body.code).toBe('demo_restricted');
    expect((await http().patch('/admin/settings').set(admin).send({ depositPercent: 15 }).expect(200)).body.depositPercent).toBe(15);

    // The seeding job, which knows the key, can set them.
    const seeded = await http().patch('/admin/settings').set(admin).set('X-Demo-Seed', SEED_KEY).send({ cliqAlias: 'BE3LI' });
    expect(seeded.status).toBe(200);
    expect((await http().patch('/admin/settings').set(admin).set('X-Demo-Seed', 'wrong').send({ cliqAlias: 'X' })).body.code).toBe('demo_restricted');
  });

  it('never reaches an outside service, and the stand-in gateway works', async () => {
    // Even if settings were somehow stored, they are not used.
    const real = app.get(IntegrationsService);
    expect(await real.get('sms')).toBeNull();
    expect(await real.get('push')).toBeNull();
    expect(await real.get('storage')).toBeNull();
    expect(await new MockPaymentProvider(demoEnv()).charge()).toMatchObject({ ok: true });
  });
});
