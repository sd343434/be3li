import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { setupApp } from '../src/app.setup';
import { LICENSE_ISSUER } from '../src/license/issuer';
import { LicenseService } from '../src/license/license.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { SMS_PROVIDER } from '../src/sms/sms.provider';
import { FakeSms } from './helpers';

const PORT = 4797;
const ISSUER_URL = `http://127.0.0.1:${PORT}`;
const KEY = 'test-admin-key-0123456789';
const ADMIN = '+962790000001';
const PANEL = 'https://admin.shop.example';
const SITE = 'https://shop.example';

/** The real licence server (license-server/server.mjs) on a throwaway data folder. */
async function startIssuer(): Promise<ChildProcess> {
  const child = spawn(process.execPath, [join(__dirname, '../../../license-server/server.mjs')], {
    env: { ...process.env, PORT: String(PORT), ADMIN_KEY: KEY, PUBLIC_URL: ISSUER_URL, DATA_DIR: mkdtempSync(join(tmpdir(), 'be3li-license-')) },
    stdio: 'ignore',
  });
  for (let i = 0; i < 50; i++) {
    if (await fetch(`${ISSUER_URL}/health`).then((r) => r.ok, () => false)) return child;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('The licence server did not start');
}
const issuer = async (path: string, body?: unknown) =>
  (await fetch(`${ISSUER_URL}${path}`, { method: 'POST', headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) })).json();
const newCode = async (buyer: string): Promise<string> => (await issuer('/admin/codes', { buyer })).code;

describe('A sold copy and its activation code', () => {
  let server: ChildProcess;
  let app: INestApplication;
  let prisma: PrismaService;
  let sms: FakeSms;
  const http = () => request(app.getHttpServer());

  async function adminToken(): Promise<string> {
    await http().post('/auth/otp/request').send({ phone: ADMIN }).expect(200);
    return (await http().post('/auth/otp/verify').send({ phone: ADMIN, code: sms.lastCode(ADMIN), app: 'admin' }).expect(200)).body.accessToken;
  }
  const activate = (token: string, code: string, domain: string, origin = PANEL) =>
    http().post('/admin/license').set({ Authorization: `Bearer ${token}`, Origin: origin }).send({ code, domain });

  beforeAll(async () => {
    server = await startIssuer();
    const { publicKey } = await (await fetch(`${ISSUER_URL}/issuer`)).json();
    sms = new FakeSms();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(LICENSE_ISSUER).useValue({ publicKey, url: ISSUER_URL })
      .overrideProvider(SMS_PROVIDER).useValue(sms)
      .compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });
  afterAll(async () => {
    await app.close();
    server.kill();
  });
  beforeEach(async () => {
    await prisma.$executeRawUnsafe('TRUNCATE users, otp_codes, sessions, settings CASCADE');
    app.get(LicenseService).forget();
    sms.sent = [];
  });

  it('answers nothing but sign-in and activation until it is activated', async () => {
    expect((await http().get('/license').set('Origin', SITE).expect(200)).body).toEqual({ required: true, active: false, domain: null });
    // Public pages, from the site and from the apps alike.
    expect((await http().get('/categories').set('Origin', SITE)).body.code).toBe('license_required');
    expect((await http().get('/settings')).body.code).toBe('license_required');
    await http().get('/health').expect(200);
    // The admin can sign in and is recognised, but the panel's data stays shut.
    const token = await adminToken();
    await http().get('/me').set({ Authorization: `Bearer ${token}`, Origin: PANEL }).expect(200);
    expect((await http().get('/admin/users').set({ Authorization: `Bearer ${token}`, Origin: PANEL })).body.code).toBe('license_required');
    // Development on the buyer's own machine needs no code.
    await http().get('/categories').set('Origin', 'http://localhost:3000').expect(200);
  });

  it('activates once, for one domain, and then serves that domain only', async () => {
    const token = await adminToken();
    const code = await newCode('First buyer');

    expect((await activate(token, 'BE3LI-AAAA-AAAA-AAAA-AAAA', 'shop.example')).body.code).toBe('license_invalid');
    // Only a domain the admin is on: not somebody else's, not a whole suffix.
    expect((await activate(token, code, 'other.example')).body.code).toBe('license_domain_invalid');
    expect((await activate(token, code, 'example')).body.code).toBe('license_domain_invalid');
    expect((await activate(token, code, 'shop.example', 'http://localhost:3001')).body.code).toBe('license_domain_invalid');
    // Only an admin.
    await http().post('/admin/license').set('Origin', PANEL).send({ code, domain: 'shop.example' }).expect(401);

    expect((await activate(token, code.toLowerCase(), 'shop.example').expect(200)).body).toEqual({ required: true, active: true, domain: 'shop.example' });
    await http().get('/categories').set('Origin', SITE).expect(200);
    await http().get('/admin/users').set({ Authorization: `Bearer ${token}`, Origin: PANEL }).expect(200);
    await http().get('/categories').expect(200); // the apps and the site's own server send no Origin
    // The licence survives a restart of the service.
    app.get(LicenseService).forget();
    await http().get('/categories').set('Origin', SITE).expect(200);
    // The same database behind another domain is not licensed.
    expect((await http().get('/categories').set('Origin', 'https://copy.example')).body.code).toBe('license_required');
    expect((await http().get('/license').set('Origin', 'https://copy.example')).body.active).toBe(false);
  });

  it('refuses a code that was already spent on another domain, or cancelled', async () => {
    const token = await adminToken();
    const code = await newCode('Second buyer');
    // Spent by somebody else's installation.
    expect((await fetch(`${ISSUER_URL}/activate`, { method: 'POST', body: JSON.stringify({ code, domain: 'first.example' }) })).status).toBe(200);
    expect((await activate(token, code, 'shop.example')).body.code).toBe('license_used');

    // The seller lets the buyer move: the code works once more.
    await issuer(`/admin/codes/${code}/reset`);
    await activate(token, code, 'shop.example').expect(200);
    // The same domain may activate again (a reinstall).
    await prisma.setting.deleteMany({ where: { key: 'license' } });
    app.get(LicenseService).forget();
    await activate(token, code, 'shop.example').expect(200);

    const cancelled = await newCode('Third buyer');
    await issuer(`/admin/codes/${cancelled}/revoke`);
    await prisma.setting.deleteMany({ where: { key: 'license' } });
    app.get(LicenseService).forget();
    expect((await activate(token, cancelled, 'shop.example')).body.code).toBe('license_invalid');
  });

  it('loses a licence the seller cancelled, at its daily check, and ignores forged ones', async () => {
    const token = await adminToken();
    const code = await newCode('Fourth buyer');
    await activate(token, code, 'shop.example').expect(200);
    await issuer(`/admin/codes/${code}/revoke`);

    // A day later the copy asks the issuer again.
    const row = await prisma.setting.findUniqueOrThrow({ where: { key: 'license' } });
    const stored = row.value as { token: string; checkedAt: string };
    await prisma.setting.update({ where: { key: 'license' }, data: { value: { ...stored, checkedAt: new Date(Date.now() - 25 * 3600 * 1000).toISOString() } } });
    app.get(LicenseService).forget();
    await http().get('/categories').set('Origin', SITE);
    for (let i = 0; i < 50 && (await prisma.setting.count({ where: { key: 'license' } })) > 0; i++) await new Promise((r) => setTimeout(r, 50));
    expect((await http().get('/categories').set('Origin', SITE)).body.code).toBe('license_required');

    // A licence edited by hand (another domain, same signature) is not a licence.
    const [payload, signature] = stored.token.split('.');
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, 'base64url').toString()), domain: 'copy.example' })).toString('base64url');
    await prisma.setting.create({ data: { key: 'license', value: { token: `${forged}.${signature}`, checkedAt: new Date().toISOString() } } });
    app.get(LicenseService).forget();
    expect((await http().get('/categories').set('Origin', 'https://copy.example')).body.code).toBe('license_required');
  });

  it('keeps the code list to the seller', async () => {
    expect((await fetch(`${ISSUER_URL}/admin/codes`)).status).toBe(401);
    expect((await fetch(`${ISSUER_URL}/admin/codes`, { headers: { Authorization: 'Bearer wrong-key-wrong-key-0000' } })).status).toBe(401);
    expect((await fetch(`${ISSUER_URL}/admin/codes`, { headers: { Authorization: `Bearer ${KEY}` } })).status).toBe(200);
  });
});
