import { generateKeyPairSync } from 'node:crypto';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { loadEnv } from '../src/config/env';
import { IntegrationsService } from '../src/integrations/integrations.service';
import { NotificationsService } from '../src/notifications/notifications.service';
import { MockPaymentProvider } from '../src/payments/payment.provider';
import { PanelSmsProvider } from '../src/sms/sms.provider';
import { StorageRouter } from '../src/storage/storage.router';
import { createTestApp, type TestApp } from './helpers';

type Actor = Awaited<ReturnType<TestApp['user']>>;
type Hit = { method: string; url: string; headers: IncomingMessage['headers']; body: string };
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 7)]);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('Integrations set from the panel', () => {
  let t: TestApp;
  let admin: Actor;
  let buyer: Actor;
  let server: Server;
  let base: string;
  let hits: Hit[] = [];
  let answer: (hit: Hit) => { status: number; body: string } = () => ({ status: 200, body: 'OK' });

  beforeAll(async () => {
    t = await createTestApp();
    // Stands in for the SMS provider, Google's token endpoint and FCM.
    server = createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        const hit = { method: req.method ?? '', url: req.url ?? '', headers: req.headers, body };
        hits.push(hit);
        const out = answer(hit);
        res.writeHead(out.status, { 'Content-Type': 'application/json' }).end(out.body);
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    process.env.FCM_ENDPOINT = base;
  });
  afterAll(async () => {
    delete process.env.FCM_ENDPOINT;
    await new Promise((r) => server.close(r));
    await t.app.close();
  });
  beforeEach(async () => {
    await t.resetDb();
    hits = [];
    answer = () => ({ status: 200, body: 'OK' });
    admin = await t.user('+962790000001', 'admin');
    buyer = await t.user('+962790000401');
  });

  const save = (kind: string, body: object, who: Actor = admin) => t.http().post(`/admin/integrations/${kind}`).set(who.auth).send(body);
  const view = async () => (await t.http().get('/admin/integrations').set(admin.auth).expect(200)).body;
  const sms = (over: object = {}) => ({ enabled: true, url: `${base}/send?to={phone_digits}&text={message}&from={sender}`, method: 'GET', sender: 'be3li', headerName: 'X-Api-Key', headerValue: 'top-secret-key', ...over });

  it('is for admins only, starts with everything off, and never gives a secret back', async () => {
    await t.http().get('/admin/integrations').set(buyer.auth).expect(403);
    await save('sms', sms(), buyer).expect(403);
    await t.http().post('/admin/integrations/sms/test').set(buyer.auth).send({ phone: '0790000402' }).expect(403);
    expect(await view()).toMatchObject({ sms: { enabled: false, hasHeaderValue: false }, push: { enabled: false, hasServiceAccount: false, projectId: null }, storage: { enabled: false, hasSecretAccessKey: false } });

    const saved = (await save('sms', sms()).expect(200)).body;
    expect(saved.sms).toMatchObject({ enabled: true, sender: 'be3li', headerName: 'X-Api-Key', hasHeaderValue: true });
    expect(JSON.stringify(saved)).not.toContain('top-secret-key');
    // At rest it is encrypted, not readable text.
    const row = await t.prisma.integration.findUniqueOrThrow({ where: { kind: 'sms' } });
    expect(row.data).not.toContain('top-secret-key');
    expect(row.data).not.toContain('be3li');
    await save('fax', {}).expect(404);
  });

  it('refuses settings that could not work', async () => {
    expect((await save('sms', sms({ url: `${base}/send?to={phone}` }))).body.code).toBe('integration_invalid'); // nowhere for the text
    expect((await save('sms', sms({ url: `${base}/send?text={message}` }))).body.code).toBe('integration_invalid'); // nowhere for the number
    expect((await save('sms', sms({ url: 'ftp://x/{phone}{message}' }))).body.code).toBe('integration_invalid');
    expect((await save('sms', sms({ method: 'DELETE' }))).body.code).toBe('integration_invalid');
    expect((await save('sms', sms({ enabled: 'yes' }))).body.code).toBe('integration_invalid');
    expect((await save('push', { enabled: true, serviceAccount: '{"not":"an account"}' })).body.code).toBe('integration_invalid');
    expect((await save('storage', { enabled: true, endpoint: 'https://s3.wasabisys.com', region: 'eu-central-1', bucket: 'be3li', accessKeyId: 'k' })).body.code).toBe('integration_invalid'); // no secret
    expect(await t.prisma.integration.count()).toBe(0);
    // Switched off, half-filled settings may wait.
    await save('storage', { enabled: false, endpoint: 'https://s3.wasabisys.com' }).expect(200);
  });

  it('sends text messages through the provider, filling the number, the text and the key', async () => {
    await save('sms', sms()).expect(200);
    const provider = new PanelSmsProvider(t.app.get(IntegrationsService), loadEnv({ ...process.env, NODE_ENV: 'production', ADMIN_PHONES: '+962790000001' }));
    await provider.send('+962790000402', 'رمز التحقق: 1234 & more');
    expect(hits).toHaveLength(1);
    const url = new URL(hits[0].url, base);
    expect(url.searchParams.get('to')).toBe('962790000402');
    expect(url.searchParams.get('text')).toBe('رمز التحقق: 1234 & more');
    expect(url.searchParams.get('from')).toBe('be3li');
    expect(hits[0].headers['x-api-key']).toBe('top-secret-key');

    // Saving again without the key keeps the stored one; POST bodies are filled the same way.
    await save('sms', sms({ url: `${base}/v2/messages`, method: 'POST', bodyType: 'json', body: '{"to":"{phone}","text":"{message}"}', headerValue: '' })).expect(200);
    await provider.send('+962790000402', 'قال "أهلاً"\nسطر ثاني');
    expect(hits[1]).toMatchObject({ method: 'POST', url: '/v2/messages' });
    expect(JSON.parse(hits[1].body)).toEqual({ to: '+962790000402', text: 'قال "أهلاً"\nسطر ثاني' });
    expect(hits[1].headers['x-api-key']).toBe('top-secret-key');

    // The provider is down: users get a clear error, the bootstrap admin can still get in to fix it.
    answer = () => ({ status: 500, body: 'no credit' });
    await expect(provider.send('+962790000402', 'x')).rejects.toMatchObject({ response: { code: 'sms_unavailable' } });
    await expect(provider.send('+962790000001', 'x')).resolves.toBeUndefined();
  });

  it('in production, with no SMS provider connected, lets only the bootstrap admins sign in', async () => {
    const production = new PanelSmsProvider(t.app.get(IntegrationsService), loadEnv({ ...process.env, NODE_ENV: 'production', ADMIN_PHONES: '+962790000001' }));
    await expect(production.send('+962790000402', 'x')).rejects.toMatchObject({ response: { code: 'sms_unavailable' } });
    await expect(production.send('+962790000001', 'x')).resolves.toBeUndefined();
    expect(hits).toHaveLength(0);
    // …and the stand-in card gateway declines everything there, so cards cannot be switched on for free goods.
    expect(await new MockPaymentProvider(loadEnv({ ...process.env, NODE_ENV: 'production', ADMIN_PHONES: '+962790000001' })).charge()).toMatchObject({ ok: false });
  });

  it('tests a connection for real and reports what the service said', async () => {
    await save('sms', sms({ enabled: false })).expect(200);
    answer = () => ({ status: 200, body: 'queued:77' });
    const ok = (await t.http().post('/admin/integrations/sms/test').set(admin.auth).send({ phone: '0790000402' }).expect(200)).body;
    expect(ok).toMatchObject({ ok: true });
    expect(ok.detail).toContain('queued:77');
    answer = () => ({ status: 401, body: 'bad key' });
    const bad = (await t.http().post('/admin/integrations/sms/test').set(admin.auth).send({ phone: '0790000402' }).expect(200)).body;
    expect(bad).toMatchObject({ ok: false });
    expect(bad.detail).toContain('401');
    expect((await t.http().post('/admin/integrations/sms/test').set(admin.auth).send({ phone: 'nope' })).body.code).toBe('phone_invalid');
    // Nothing set for storage: the test says so instead of crashing.
    expect((await t.http().post('/admin/integrations/storage/test').set(admin.auth).send({}).expect(200)).body.ok).toBe(false);
  });

  it('pushes notifications through Firebase to the phones a user signed in on', async () => {
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
    const account = JSON.stringify({ type: 'service_account', project_id: 'be3li-test', client_email: 'push@be3li-test.iam.gserviceaccount.com', private_key: privateKey, token_uri: `${base}/token` });
    answer = (hit) => (hit.url === '/token' ? { status: 200, body: JSON.stringify({ access_token: 'ya29.test', expires_in: 3600 }) } : hit.body.includes('dead-device') ? { status: 404, body: '{}' } : { status: 200, body: '{}' });
    const saved = (await save('push', { enabled: true, serviceAccount: account }).expect(200)).body;
    expect(saved.push).toMatchObject({ enabled: true, hasServiceAccount: true, projectId: 'be3li-test' });
    expect(JSON.stringify(saved)).not.toContain('PRIVATE KEY');
    expect((await t.http().post('/admin/integrations/push/test').set(admin.auth).send({}).expect(200)).body.ok).toBe(true);

    // Two phones for the buyer, one of which no longer has the app.
    await t.http().post('/devices').send({ token: 'x'.repeat(40), platform: 'android' }).expect(401);
    await t.http().post('/devices').set(buyer.auth).send({ token: 'live-device-token-0000000000000000', platform: 'android', locale: 'en' }).expect(204);
    await t.http().post('/devices').set(buyer.auth).send({ token: 'dead-device-token-0000000000000000', platform: 'ios' }).expect(204);
    await t.http().post('/devices').set(buyer.auth).send({ token: 'short', platform: 'android' }).expect(400);
    expect((await view()).push.devices).toBe(2);

    hits = [];
    await t.app.get(NotificationsService).notify(buyer.id, 'order_at_warehouse', { number: 1052, orderId: 'o1' });
    await wait(400);
    const sends = hits.filter((h) => h.url === '/v1/projects/be3li-test/messages:send');
    expect(sends).toHaveLength(2);
    expect(sends[0].headers.authorization).toBe('Bearer ya29.test');
    const live = sends.map((h) => JSON.parse(h.body).message).find((m) => m.token.startsWith('live'));
    expect(live).toMatchObject({ notification: { title: 'be3li', body: 'Order #1052 reached the delivery company warehouse' }, data: { type: 'order_at_warehouse', number: '1052', orderId: 'o1' } });
    // The dead phone is forgotten; the in-app notification is there either way.
    expect((await t.prisma.deviceToken.findMany()).map((d) => d.token)).toEqual(['live-device-token-0000000000000000']);
    expect(await t.prisma.notification.count({ where: { userId: buyer.id, type: 'order_at_warehouse' } })).toBe(1);

    // A phone belongs to whoever signed in on it last; signing out removes it.
    await t.http().post('/devices').set(admin.auth).send({ token: 'live-device-token-0000000000000000', platform: 'android' }).expect(204);
    expect((await t.prisma.deviceToken.findFirstOrThrow()).userId).toBe(admin.id);
    await t.http().post('/devices/remove').set(buyer.auth).send({ token: 'live-device-token-0000000000000000' }).expect(204);
    expect(await t.prisma.deviceToken.count()).toBe(1);
    await t.http().post('/devices/remove').set(admin.auth).send({ token: 'live-device-token-0000000000000000' }).expect(204);
    expect(await t.prisma.deviceToken.count()).toBe(0);
  });

  it('keeps files where they were put when a bucket is connected later', async () => {
    const before = (await t.http().post('/uploads').set(buyer.auth).attach('file', PNG, 'a.png').expect(201)).body.id;
    expect((await t.prisma.upload.findUniqueOrThrow({ where: { id: before } })).storage).toBe('local');
    // A bucket is connected (nothing listens there): the old file still comes from the disk.
    await save('storage', { enabled: true, endpoint: 'https://s3.invalid.example', region: 'eu-central-1', bucket: 'be3li', accessKeyId: 'k', secretAccessKey: 'very-secret' }).expect(200);
    expect(JSON.stringify(await view())).not.toContain('very-secret');
    expect((await t.http().get(`/uploads/${before}`).set(buyer.auth).expect(200)).body.length).toBe(PNG.length);
    const router = t.app.get(StorageRouter);
    expect(await router.directUrl('listings/x.png', 'local')).toBeNull();
    expect(await router.directUrl('listings/x.png', 's3')).toContain('https://s3.invalid.example/be3li/listings/x.png');
    // Switched off again: new files go back to the disk.
    await save('storage', { enabled: false }).expect(200);
    const after = (await t.http().post('/uploads').set(buyer.auth).attach('file', PNG, 'b.png').expect(201)).body.id;
    expect((await t.prisma.upload.findUniqueOrThrow({ where: { id: after } })).storage).toBe('local');
  });
});
