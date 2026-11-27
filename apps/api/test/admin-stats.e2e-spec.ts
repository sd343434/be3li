import { createTestApp, type TestApp } from './helpers';

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);

describe('Admin dashboard stats', () => {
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

  const apply = async (auth: Record<string, string>, businessName: string) => {
    const idDocumentId = (await t.http().post('/uploads').set(auth).attach('file', PNG, 'id.png').expect(201)).body.id;
    return (
      await t.http().post('/seller/application').set(auth).send({
        businessName, contactPhone: '+962790000099', governorate: 'amman', city: 'عمّان', address: 'شارع الجامعة 12', activityType: 'أثاث',
        idDocumentId, pickupLat: 31.95, pickupLng: 35.91, pickupAddress: 'مقابل البوابة الرئيسية',
      }).expect(201)
    ).body;
  };

  it('is for admins only', async () => {
    const buyer = await t.user('+962790000050');
    await t.http().get('/admin/stats').set(buyer.auth).expect(403);
    await t.http().get('/admin/stats').expect(401);
  });

  it('counts applications, sellers, users and categories as they really are', async () => {
    const admin = await t.user('+962790000001', 'admin');
    const a = await t.user('+962790000051');
    const b = await t.user('+962790000052');
    const c = await t.user('+962790000053');
    const appA = await apply(a.auth, 'متجر أ');
    const appB = await apply(b.auth, 'متجر ب');
    await apply(c.auth, 'متجر ج');
    await t.http().post(`/admin/seller-applications/${appA.id}/approve`).set(admin.auth).expect(200);
    await t.http().post(`/admin/seller-applications/${appB.id}/reject`).set(admin.auth).send({ reason: 'الهوية مش واضحة' }).expect(200);
    const main = (await t.http().post('/admin/categories').set(admin.auth).send({ slug: 'vehicles', nameAr: 'سيارات', nameEn: 'Vehicles' }).expect(201)).body;
    await t.http().post('/admin/categories').set(admin.auth).send({ slug: 'cars', nameAr: 'سيارات صغيرة', nameEn: 'Cars', parentId: main.id, isActive: false }).expect(201);

    const { body } = await t.http().get('/admin/stats').set(admin.auth).expect(200);
    expect(body.applications).toEqual({ pending: 1, approved: 1, rejected: 1, total: 3 });
    expect(body.users).toEqual({ total: 4, sellersApproved: 1, sellersSuspended: 0 });
    expect(body.categories).toEqual({ total: 2, active: 1 });
    expect(body.mainCategories).toEqual([{ id: main.id, nameAr: 'سيارات', nameEn: 'Vehicles', isActive: true, children: 1 }]);

    expect(body.days).toHaveLength(7);
    const today = body.days[6];
    expect(today.date).toBe(new Date().toISOString().slice(0, 10));
    expect(today).toMatchObject({ newUsers: 4, applications: 3, approved: 1, rejected: 1 });
    expect(body.days.slice(0, 6).every((d: { newUsers: number }) => d.newUsers === 0)).toBe(true);

    expect(body.recentApplications.map((x: { businessName: string }) => x.businessName)).toEqual(['متجر ج', 'متجر ب', 'متجر أ']);
    expect(body.recentApplications[0]).toMatchObject({ status: 'pending', applicantPhone: '+962790000053' });
    expect(body.recentUsers).toHaveLength(3);
  });

  it('answers with zeros on an empty platform', async () => {
    const admin = await t.user('+962790000001', 'admin');
    const { body } = await t.http().get('/admin/stats').set(admin.auth).expect(200);
    expect(body.applications.total).toBe(0);
    expect(body.recentApplications).toEqual([]);
    expect(body.mainCategories).toEqual([]);
  });
});
