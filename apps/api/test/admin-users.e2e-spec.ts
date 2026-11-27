import { createTestApp, type TestApp } from './helpers';

const ADMIN_PHONE = '+962790000001';
const BUYER_PHONE = '+962790000020';

describe('Roles and the admin users API', () => {
  let t: TestApp;
  let adminToken: string;
  let buyerToken: string;
  let buyerId: string;
  let buyerRefresh: string;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.app.close();
  });
  beforeEach(async () => {
    await t.resetDb();
    adminToken = (await t.signIn(ADMIN_PHONE, 'admin')).body.accessToken;
    const buyer = (await t.signIn(BUYER_PHONE)).body;
    buyerToken = buyer.accessToken;
    buyerRefresh = buyer.refreshToken;
    buyerId = buyer.user.id;
  });

  const as = (token: string) => ({ Authorization: `Bearer ${token}` });

  it('keeps non-admins out of admin routes', async () => {
    const list = await t.http().get('/admin/users').set(as(buyerToken));
    expect(list.status).toBe(403);
    expect(list.body.code).toBe('forbidden');
    await t.http().patch(`/admin/users/${buyerId}`).set(as(buyerToken)).send({ role: 'admin' }).expect(403);
    await t.http().get('/admin/users').expect(401);
    expect((await t.prisma.user.findUniqueOrThrow({ where: { id: buyerId } })).role).toBe('buyer');
  });

  it('lists and searches users for an admin', async () => {
    const all = await t.http().get('/admin/users').set(as(adminToken)).expect(200);
    expect(all.body.total).toBe(2);
    const found = await t.http().get('/admin/users').query({ q: '0000020' }).set(as(adminToken)).expect(200);
    expect(found.body.items.map((u: { id: string }) => u.id)).toEqual([buyerId]);
    const admins = await t.http().get('/admin/users').query({ role: 'admin' }).set(as(adminToken)).expect(200);
    expect(admins.body.total).toBe(1);
  });

  it('disabling a user ends their sessions immediately and blocks sign-in', async () => {
    const res = await t.http().patch(`/admin/users/${buyerId}`).set(as(adminToken)).send({ isActive: false });
    expect(res.status).toBe(200);
    expect(res.body.isActive).toBe(false);

    expect((await t.http().get('/me').set(as(buyerToken))).status).toBe(401);
    expect((await t.http().post('/auth/refresh').send({ refreshToken: buyerRefresh })).status).toBe(401);

    await t.prisma.$executeRawUnsafe(`UPDATE otp_codes SET created_at = created_at - interval '2 minutes'`);
    const signIn = await t.signIn(BUYER_PHONE);
    expect(signIn.body.code).toBe('account_disabled');
  });

  it('promotes a buyer to admin, who must sign in again to use it', async () => {
    await t.http().patch(`/admin/users/${buyerId}`).set(as(adminToken)).send({ role: 'admin' }).expect(200);
    expect((await t.http().get('/me').set(as(buyerToken))).status).toBe(401);

    await t.prisma.$executeRawUnsafe(`UPDATE otp_codes SET created_at = created_at - interval '2 minutes'`);
    const again = await t.signIn(BUYER_PHONE, 'admin');
    expect(again.status).toBe(200);
    await t.http().get('/admin/users').set(as(again.body.accessToken)).expect(200);
  });

  it('cannot hand out seller or courier roles, or change a seller/courier role', async () => {
    for (const role of ['seller', 'courier']) {
      const res = await t.http().patch(`/admin/users/${buyerId}`).set(as(adminToken)).send({ role });
      expect(res.status).toBe(400);
    }
    await t.prisma.user.update({ where: { id: buyerId }, data: { role: 'seller', sellerStatus: 'approved' } });
    const res = await t.http().patch(`/admin/users/${buyerId}`).set(as(adminToken)).send({ role: 'buyer' });
    expect(res.status).toBe(403);
  });

  it('does not let an admin disable or demote themselves', async () => {
    const me = await t.http().get('/me').set(as(adminToken)).expect(200);
    for (const patch of [{ isActive: false }, { role: 'buyer' }]) {
      const res = await t.http().patch(`/admin/users/${me.body.id}`).set(as(adminToken)).send(patch);
      expect(res.status).toBe(403);
    }
  });

  it('returns 404 for an unknown user and 400 for a malformed id', async () => {
    await t.http()
      .patch('/admin/users/00000000-0000-4000-8000-000000000000')
      .set(as(adminToken))
      .send({ isActive: false })
      .expect(404);
    await t.http().patch('/admin/users/not-a-uuid').set(as(adminToken)).send({ isActive: false }).expect(400);
  });
});
