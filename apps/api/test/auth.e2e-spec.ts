import { createTestApp, type TestApp } from './helpers';
import { OTP_IP_MAX_PER_HOUR, OTP_MAX_ATTEMPTS } from '../src/auth/auth.constants';

const PHONE = '+962790000010';
const ADMIN_PHONE = '+962790000001'; // listed in ADMIN_PHONES (test/env.ts)

describe('Auth (OTP sign-in)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.app.close();
  });
  beforeEach(async () => {
    await t.resetDb();
  });

  /** Moves stored codes into the past so the resend wait does not block a test. */
  const ageCodes = (seconds: number) =>
    t.prisma.$executeRawUnsafe(
      `UPDATE otp_codes SET created_at = created_at - interval '${seconds} seconds'`,
    );

  it('signs a new phone in as a buyer and returns working tokens', async () => {
    const res = await t.signIn(PHONE);
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({
      phone: PHONE,
      role: 'buyer',
      sellerStatus: 'none',
      locale: 'ar',
    });

    const me = await t.http().get('/me').set('Authorization', `Bearer ${res.body.accessToken}`);
    expect(me.status).toBe(200);
    expect(me.body.id).toBe(res.body.user.id);
  });

  it('signs the same phone in again as the same user', async () => {
    const first = await t.signIn(PHONE);
    await ageCodes(120);
    const second = await t.signIn('00962 79 000 0010');
    expect(second.body.user.id).toBe(first.body.user.id);
    expect(await t.prisma.user.count()).toBe(1);
  });

  it('never returns the code in the response outside dev mode, and stores it hashed', async () => {
    const res = await t.http().post('/auth/otp/request').send({ phone: PHONE }).expect(200);
    expect(res.body.devCode).toBeUndefined();
    const code = t.sms.lastCode(PHONE);
    const row = await t.prisma.otpCode.findFirstOrThrow({ where: { phone: PHONE } });
    expect(row.codeHash).not.toContain(code);
  });

  it('rejects an invalid phone number', async () => {
    const res = await t.http().post('/auth/otp/request').send({ phone: '12345' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('phone_invalid');
  });

  it('rejects a wrong code and does not create a user', async () => {
    await t.http().post('/auth/otp/request').send({ phone: PHONE }).expect(200);
    const real = t.sms.lastCode(PHONE);
    const wrong = real === '000000' ? '111111' : '000000';
    const res = await t.http().post('/auth/otp/verify').send({ phone: PHONE, code: wrong, app: 'mobile' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('otp_invalid');
    expect(await t.prisma.user.count()).toBe(0);
  });

  it('locks a code after too many wrong attempts, even for the right code', async () => {
    await t.http().post('/auth/otp/request').send({ phone: PHONE }).expect(200);
    const real = t.sms.lastCode(PHONE);
    const wrong = real === '000000' ? '111111' : '000000';
    for (let i = 0; i < OTP_MAX_ATTEMPTS; i++) {
      await t.http().post('/auth/otp/verify').send({ phone: PHONE, code: wrong, app: 'mobile' }).expect(400);
    }
    const res = await t.http().post('/auth/otp/verify').send({ phone: PHONE, code: real, app: 'mobile' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('otp_too_many_attempts');
  });

  it('accepts a code only once', async () => {
    await t.http().post('/auth/otp/request').send({ phone: PHONE }).expect(200);
    const body = { phone: PHONE, code: t.sms.lastCode(PHONE), app: 'mobile' };
    await t.http().post('/auth/otp/verify').send(body).expect(200);
    const again = await t.http().post('/auth/otp/verify').send(body);
    expect(again.status).toBe(400);
    expect(again.body.code).toBe('otp_invalid');
  });

  it('rejects an expired code', async () => {
    await t.http().post('/auth/otp/request').send({ phone: PHONE }).expect(200);
    await t.prisma.otpCode.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    const res = await t.http()
      .post('/auth/otp/verify')
      .send({ phone: PHONE, code: t.sms.lastCode(PHONE), app: 'mobile' });
    expect(res.body.code).toBe('otp_invalid');
  });

  it('invalidates the previous code when a new one is requested', async () => {
    await t.http().post('/auth/otp/request').send({ phone: PHONE }).expect(200);
    const old = t.sms.lastCode(PHONE);
    await ageCodes(120);
    await t.http().post('/auth/otp/request').send({ phone: PHONE }).expect(200);
    const fresh = t.sms.lastCode(PHONE);
    if (old !== fresh) {
      const res = await t.http().post('/auth/otp/verify').send({ phone: PHONE, code: old, app: 'mobile' });
      expect(res.body.code).toBe('otp_invalid');
    }
    await t.http().post('/auth/otp/verify').send({ phone: PHONE, code: fresh, app: 'mobile' }).expect(200);
  });

  it('makes the user wait before resending, and caps codes per hour', async () => {
    await t.http().post('/auth/otp/request').send({ phone: PHONE }).expect(200);
    const soon = await t.http().post('/auth/otp/request').send({ phone: PHONE });
    expect(soon.status).toBe(429);
    expect(soon.body.code).toBe('otp_rate_limited');
    expect(soon.body.retryAfterSeconds).toBeGreaterThan(0);
    expect(t.sms.sent).toHaveLength(1);

    for (let i = 0; i < 4; i++) {
      await ageCodes(120);
      await t.http().post('/auth/otp/request').send({ phone: PHONE }).expect(200);
    }
    await ageCodes(120);
    const capped = await t.http().post('/auth/otp/request').send({ phone: PHONE });
    expect(capped.status).toBe(429);
    expect(t.sms.sent).toHaveLength(5);
  });

  it('caps code requests per IP across different phone numbers', async () => {
    for (let i = 0; i < OTP_IP_MAX_PER_HOUR; i++) {
      await t.http().post('/auth/otp/request').send({ phone: `+9627900001${String(i).padStart(2, '0')}` }).expect(200);
    }
    const res = await t.http().post('/auth/otp/request').send({ phone: '+962790000199' });
    expect(res.status).toBe(429);
    expect(t.sms.sent).toHaveLength(OTP_IP_MAX_PER_HOUR);
  });

  it('rotates refresh tokens: the new one works, the old one stops working', async () => {
    const { body: session } = await t.signIn(PHONE);
    const refreshed = await t.http().post('/auth/refresh').send({ refreshToken: session.refreshToken });
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.refreshToken).not.toBe(session.refreshToken);

    await t.http().get('/me').set('Authorization', `Bearer ${refreshed.body.accessToken}`).expect(200);

    const reuse = await t.http().post('/auth/refresh').send({ refreshToken: session.refreshToken });
    expect(reuse.status).toBe(401);
    expect(reuse.body.code).toBe('session_expired');
  });

  it('ends the session on logout, for both tokens', async () => {
    const { body: session } = await t.signIn(PHONE);
    await t.http().post('/auth/logout').send({ refreshToken: session.refreshToken }).expect(204);
    await t.http().get('/me').set('Authorization', `Bearer ${session.accessToken}`).expect(401);
    await t.http().post('/auth/refresh').send({ refreshToken: session.refreshToken }).expect(401);
  });

  it('requires a valid token on protected routes', async () => {
    expect((await t.http().get('/me')).status).toBe(401);
    expect((await t.http().get('/me').set('Authorization', 'Bearer nope')).status).toBe(401);
  });

  it('lets a user update their name and language, and nothing else', async () => {
    const { body: session } = await t.signIn(PHONE);
    const res = await t.http()
      .patch('/me')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send({ name: '  سارة  ', locale: 'en', role: 'admin', sellerStatus: 'approved' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ name: 'سارة', locale: 'en', role: 'buyer', sellerStatus: 'none' });
  });

  describe('per-app sign-in rules', () => {
    it('does not let a regular phone into the admin panel or courier app, and creates no account', async () => {
      for (const app of ['admin', 'courier'] as const) {
        await ageCodes(120);
        const res = await t.signIn(PHONE, app);
        expect(res.status).toBe(403);
        expect(res.body.code).toBe('wrong_app');
      }
      expect(await t.prisma.user.count()).toBe(0);
    });

    it('does not let an existing buyer into the admin panel', async () => {
      await t.signIn(PHONE);
      await ageCodes(120);
      const res = await t.signIn(PHONE, 'admin');
      expect(res.status).toBe(403);
    });

    it('makes a phone listed in ADMIN_PHONES an admin', async () => {
      const res = await t.signIn(ADMIN_PHONE, 'admin');
      expect(res.status).toBe(200);
      expect(res.body.user.role).toBe('admin');
    });

    it('admits a courier to the courier app only', async () => {
      await t.prisma.user.create({ data: { phone: PHONE, role: 'courier' } });
      expect((await t.signIn(PHONE, 'courier')).status).toBe(200);
      await ageCodes(120);
      const res = await t.signIn(PHONE, 'mobile');
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('wrong_app');
    });

    it('refuses a disabled account', async () => {
      await t.prisma.user.create({ data: { phone: PHONE, isActive: false } });
      const res = await t.signIn(PHONE);
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('account_disabled');
    });
  });
});
