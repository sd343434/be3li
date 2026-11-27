import { createTestApp, type TestApp } from './helpers';

const ADMIN_PHONE = '+962790000001';
const BUYER = '+962790000030';
const OTHER = '+962790000031';

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);
const PDF = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(64, 2)]);

describe('Seller applications and review', () => {
  let t: TestApp;
  let admin: Awaited<ReturnType<TestApp['user']>>;
  let buyer: Awaited<ReturnType<TestApp['user']>>;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.app.close();
  });
  beforeEach(async () => {
    await t.resetDb();
    admin = await t.user(ADMIN_PHONE, 'admin');
    buyer = await t.user(BUYER);
  });

  const upload = async (auth: Record<string, string>, data: Buffer = PNG, name = 'id.png') =>
    (await t.http().post('/uploads').set(auth).attach('file', data, name).expect(201)).body.id as string;

  const form = async (auth: Record<string, string>, over: object = {}) => ({
    businessName: 'متجر سارة',
    contactPhone: '+962790000099',
    governorate: 'amman',
    city: 'عمّان',
    address: 'شارع الجامعة، بناية 12',
    activityType: 'إلكترونيات',
    idDocumentId: await upload(auth),
    pickupLat: 31.9539,
    pickupLng: 35.9106,
    pickupAddress: 'مقابل البوابة الرئيسية، الطابق الأرضي',
    ...over,
  });

  const apply = async (who = buyer, over: object = {}) =>
    t.http().post('/seller/application').set(who.auth).send(await form(who.auth, over));

  const notifications = async (who = buyer) =>
    (await t.http().get('/notifications').set(who.auth).expect(200)).body;

  const me = async (who = buyer) => (await t.http().get('/me').set(who.auth).expect(200)).body;

  describe('documents', () => {
    it('stores an upload and lets only its owner and admins read it', async () => {
      const id = await upload(buyer.auth, PDF, 'register.pdf');
      const mine = await t.http().get(`/uploads/${id}`).set(buyer.auth).expect(200);
      expect(mine.headers['content-type']).toBe('application/pdf');
      expect(mine.headers['cache-control']).toContain('no-store');
      expect(Buffer.compare(mine.body, PDF)).toBe(0);

      await t.http().get(`/uploads/${id}`).set(admin.auth).expect(200);
      const other = await t.user(OTHER);
      await t.http().get(`/uploads/${id}`).set(other.auth).expect(404);
      await t.http().get(`/uploads/${id}`).expect(401);
    });

    it('decides the type from the content, not the file name', async () => {
      const disguised = await t.http().post('/uploads').set(buyer.auth).attach('file', Buffer.from('<html><script>alert(1)</script></html>'), 'id.png');
      expect(disguised.status).toBe(400);
      expect(disguised.body.code).toBe('upload_invalid');

      const renamed = await t.http().post('/uploads').set(buyer.auth).attach('file', PNG, 'evil.html').expect(201);
      expect(renamed.body.mimeType).toBe('image/png');
    });

    it('rejects a missing file and a file over 8 MB', async () => {
      expect((await t.http().post('/uploads').set(buyer.auth)).body.code).toBe('upload_invalid');
      const big = Buffer.concat([PNG, Buffer.alloc(8 * 1024 * 1024)]);
      const res = await t.http().post('/uploads').set(buyer.auth).attach('file', big, 'big.png');
      expect(res.status).toBe(413);
      expect(res.body.code).toBe('upload_too_large');
      expect(await t.prisma.upload.count()).toBe(0);
    });
  });

  describe('applying', () => {
    it('moves a buyer to pending, without the commercial register', async () => {
      expect((await t.http().get('/seller/application').set(buyer.auth).expect(200)).body).toEqual({});
      const res = await apply();
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ status: 'pending', businessName: 'متجر سارة', commercialRegister: null, pickupLat: 31.9539 });
      expect(await me()).toMatchObject({ role: 'buyer', sellerStatus: 'pending' });

      const mine = await t.http().get('/seller/application').set(buyer.auth).expect(200);
      expect(mine.body.id).toBe(res.body.id);
      expect((await notifications()).items[0].type).toBe('seller_application_received');
    });

    it('accepts an optional commercial register', async () => {
      const commercialRegisterId = await upload(buyer.auth, PDF, 'cr.pdf');
      const res = await apply(buyer, { commercialRegisterId });
      expect(res.body.commercialRegister).toMatchObject({ id: commercialRegisterId, mimeType: 'application/pdf' });
    });

    it.each([
      ['no ID document', { idDocumentId: undefined }],
      ['no pickup location', { pickupLat: undefined, pickupLng: undefined }],
      ['no governorate', { governorate: undefined }],
      ['an unknown governorate', { governorate: 'atlantis' }],
      ['an impossible latitude', { pickupLat: 120 }],
      ['no pickup address', { pickupAddress: '' }],
      ['a one-letter business name', { businessName: 'A' }],
    ])('refuses an application with %s', async (_name, over) => {
      const res = await apply(buyer, over);
      expect(res.status).toBe(400);
      expect(await me()).toMatchObject({ sellerStatus: 'none' });
    });

    it('refuses an invalid contact phone', async () => {
      const res = await apply(buyer, { contactPhone: '12345' });
      expect(res.body.code).toBe('phone_invalid');
    });

    it("refuses someone else's document, an unknown one, or the same file twice", async () => {
      const other = await t.user(OTHER);
      const theirs = await upload(other.auth);
      expect((await apply(buyer, { idDocumentId: theirs })).body.code).toBe('upload_invalid');
      expect((await apply(buyer, { idDocumentId: '00000000-0000-4000-8000-000000000000' })).body.code).toBe('upload_invalid');
      const same = await upload(buyer.auth);
      expect((await apply(buyer, { idDocumentId: same, commercialRegisterId: same })).body.code).toBe('upload_invalid');
      expect(await t.prisma.sellerApplication.count()).toBe(0);
    });

    it('allows only one application under review, even when two arrive together', async () => {
      const [a, b] = await Promise.all([form(buyer.auth), form(buyer.auth)]);
      const results = await Promise.all([
        t.http().post('/seller/application').set(buyer.auth).send(a),
        t.http().post('/seller/application').set(buyer.auth).send(b),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      expect((await apply()).body.code).toBe('application_not_allowed');
      expect(await t.prisma.sellerApplication.count()).toBe(1);
    });
  });

  describe('review by the admin team', () => {
    it('is closed to non-admins', async () => {
      const { body: app } = await apply();
      await t.http().get('/admin/seller-applications').set(buyer.auth).expect(403);
      await t.http().post(`/admin/seller-applications/${app.id}/approve`).set(buyer.auth).expect(403);
      await t.http().post(`/admin/seller-applications/${app.id}/approve`).expect(401);
      expect(await me()).toMatchObject({ role: 'buyer', sellerStatus: 'pending' });
    });

    it('lists pending applications oldest first, with the applicant', async () => {
      const other = await t.user(OTHER);
      const first = (await apply()).body;
      const second = (await apply(other)).body;
      const list = await t.http().get('/admin/seller-applications').set(admin.auth).expect(200);
      expect(list.body.total).toBe(2);
      expect(list.body.items.map((a: { id: string }) => a.id)).toEqual([first.id, second.id]);
      expect(list.body.items[0].user.phone).toBe(BUYER);
    });

    it('approving makes the user a verified seller and notifies them', async () => {
      const { body: app } = await apply();
      const res = await t.http().post(`/admin/seller-applications/${app.id}/approve`).set(admin.auth);
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('approved');
      // The same session works straight away: no need to sign in again.
      expect(await me()).toMatchObject({ role: 'seller', sellerStatus: 'approved' });
      expect((await notifications()).items[0].type).toBe('seller_approved');
      expect((await notifications()).unread).toBe(2);

      const pending = await t.http().get('/admin/seller-applications').set(admin.auth);
      expect(pending.body.total).toBe(0);
      const approved = await t.http().get('/admin/seller-applications').query({ status: 'approved' }).set(admin.auth);
      expect(approved.body.total).toBe(1);
    });

    it('rejecting needs a written reason, which reaches the user', async () => {
      const { body: app } = await apply();
      const url = `/admin/seller-applications/${app.id}/reject`;
      await t.http().post(url).set(admin.auth).send({}).expect(400);
      await t.http().post(url).set(admin.auth).send({ reason: 'لا' }).expect(400);
      expect(await me()).toMatchObject({ sellerStatus: 'pending' });

      const reason = 'صورة الهوية مش واضحة';
      await t.http().post(url).set(admin.auth).send({ reason }).expect(200);
      expect(await me()).toMatchObject({ role: 'buyer', sellerStatus: 'rejected' });
      const mine = await t.http().get('/seller/application').set(buyer.auth);
      expect(mine.body).toMatchObject({ status: 'rejected', rejectReason: reason });
      expect((await notifications()).items[0]).toMatchObject({ type: 'seller_rejected', data: { reason } });
    });

    it('lets a rejected user edit and apply again, keeping the history', async () => {
      const first = (await apply()).body;
      await t.http().post(`/admin/seller-applications/${first.id}/reject`).set(admin.auth).send({ reason: 'العنوان ناقص' });
      const second = await apply(buyer, { address: 'شارع المدينة المنورة، بناية 5' });
      expect(second.status).toBe(201);
      expect(await me()).toMatchObject({ sellerStatus: 'pending' });
      const detail = await t.http().get(`/admin/seller-applications/${second.body.id}`).set(admin.auth).expect(200);
      expect(detail.body.previousApplications).toBe(1);
      expect(await t.prisma.sellerApplication.count()).toBe(2);
    });

    it('decides an application only once, even with two admins at the same moment', async () => {
      const { body: app } = await apply();
      const results = await Promise.all([
        t.http().post(`/admin/seller-applications/${app.id}/approve`).set(admin.auth),
        t.http().post(`/admin/seller-applications/${app.id}/reject`).set(admin.auth).send({ reason: 'سبب للتجربة' }),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      const winner = results.find((r) => r.status === 200)!.body.status;
      expect((await me()).sellerStatus).toBe(winner);
      const again = await t.http().post(`/admin/seller-applications/${app.id}/approve`).set(admin.auth);
      expect(again.body.code).toBe('application_already_reviewed');
    });

    it('answers 404 for an application that does not exist', async () => {
      await t.http().post('/admin/seller-applications/00000000-0000-4000-8000-000000000000/approve').set(admin.auth).expect(404);
    });

    it('an approved seller cannot apply again', async () => {
      const { body: app } = await apply();
      await t.http().post(`/admin/seller-applications/${app.id}/approve`).set(admin.auth);
      expect((await apply()).body.code).toBe('application_not_allowed');
    });
  });

  describe('suspension', () => {
    const approve = async () => {
      const { body: app } = await apply();
      await t.http().post(`/admin/seller-applications/${app.id}/approve`).set(admin.auth).expect(200);
    };

    it('suspends an approved seller with a reason, and reinstates them', async () => {
      await approve();
      const url = `/admin/sellers/${buyer.id}`;
      await t.http().post(`${url}/suspend`).set(admin.auth).send({}).expect(400);
      await t.http().post(`${url}/suspend`).set(admin.auth).send({ reason: 'بلاغات متكررة' }).expect(200);
      expect(await me()).toMatchObject({ role: 'seller', sellerStatus: 'suspended' });
      expect((await notifications()).items[0]).toMatchObject({ type: 'seller_suspended', data: { reason: 'بلاغات متكررة' } });
      // A suspended seller cannot get around it with a new application.
      expect((await apply()).body.code).toBe('application_not_allowed');

      await t.http().post(`${url}/reinstate`).set(admin.auth).expect(200);
      expect(await me()).toMatchObject({ sellerStatus: 'approved' });
      expect((await notifications()).items[0].type).toBe('seller_reinstated');
    });

    it('only applies to sellers in the right state', async () => {
      const url = `/admin/sellers/${buyer.id}`;
      expect((await t.http().post(`${url}/suspend`).set(admin.auth).send({ reason: 'سبب للتجربة' })).body.code).toBe('seller_state_invalid');
      await approve();
      expect((await t.http().post(`${url}/reinstate`).set(admin.auth)).body.code).toBe('seller_state_invalid');
      await t.http().post(`${url}/suspend`).set(buyer.auth).send({ reason: 'سبب للتجربة' }).expect(403);
      await t.http().post('/admin/sellers/00000000-0000-4000-8000-000000000000/suspend').set(admin.auth).send({ reason: 'سبب للتجربة' }).expect(404);
    });
  });

  it('marks notifications as read, for their owner only', async () => {
    await apply();
    const other = await t.user(OTHER);
    await t.http().post('/notifications/read-all').set(other.auth).expect(204);
    expect((await notifications()).unread).toBe(1);
    await t.http().post('/notifications/read-all').set(buyer.auth).expect(204);
    expect((await notifications()).unread).toBe(0);
    expect((await notifications(other)).items).toEqual([]);
  });
});
