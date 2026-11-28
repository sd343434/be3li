import { createTestApp, type TestApp } from './helpers';

const PNG = (seed: number) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, seed)]);
type Actor = Awaited<ReturnType<TestApp['user']>>;

describe('Wallet top-up by CliQ transfer', () => {
  let t: TestApp;
  let admin: Actor;
  let buyer: Actor;
  let other: Actor;
  let seed = 1;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.app.close();
  });

  beforeEach(async () => {
    await t.resetDb();
    admin = await t.user('+962790000001', 'admin');
    buyer = await t.user('+962790000161');
    other = await t.user('+962790000162');
    // The real setup: no card gateway, a CliQ alias to transfer to.
    await t.http().patch('/admin/settings').set(admin.auth).send({ cardPaymentsEnabled: false, cliqAlias: 'BE3LI', cliqName: 'بيعلي للتجارة' }).expect(200);
  });

  const receipt = async (who: Actor = buyer) => (await t.http().post('/uploads').query({ purpose: 'transfer_receipt' }).set(who.auth).attach('file', PNG(seed++), 'r.png').expect(201)).body.id as string;
  const request = async (amount: number, who: Actor = buyer, receiptId?: string) => t.http().post('/wallet/topup-requests').set(who.auth).send({ amount, receiptId: receiptId ?? (await receipt(who)) });
  const balance = async (who: Actor = buyer) => (await t.http().get('/wallet').set(who.auth).expect(200)).body.balance;
  const pending = async () => (await t.http().get('/admin/topup-requests').set(admin.auth).expect(200)).body;
  const notes = async (who: Actor = buyer) => ((await t.http().get('/notifications').set(who.auth).expect(200)).body.items as { type: string }[]).map((n) => n.type);

  it('tells the apps where to transfer, and that cards are off', async () => {
    expect((await t.http().get('/settings').expect(200)).body).toMatchObject({ cardPaymentsEnabled: false, cliqAlias: 'BE3LI', cliqName: 'بيعلي للتجارة' });
  });

  it('credits nothing until an admin confirms the transfer', async () => {
    const created = await request(25);
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ amount: '25.000', status: 'pending', credited: null });
    expect(await balance()).toBe('0.000');

    const queue = await pending();
    expect(queue).toEqual([expect.objectContaining({ id: created.body.id, amount: '25.000', userPhone: '+962790000161' })]);
    // The admin can open the receipt; another user cannot.
    await t.http().get(`/uploads/${queue[0].receiptId}`).set(admin.auth).expect(200);
    await t.http().get(`/uploads/${queue[0].receiptId}`).set(other.auth).expect(404);
    await t.http().get(`/media/${queue[0].receiptId}`).expect(404);

    await t.http().post(`/admin/topup-requests/${created.body.id}/approve`).set(admin.auth).send({}).expect(204);
    expect(await balance()).toBe('25.000');
    expect(await notes()).toContain('topup_approved');
    expect(await pending()).toHaveLength(0);
    expect((await t.http().get('/wallet/topup-requests').set(buyer.auth).expect(200)).body[0]).toMatchObject({ status: 'approved', credited: '25.000' });
  });

  it('credits the amount that actually arrived when the admin corrects it', async () => {
    const created = (await request(50)).body;
    await t.http().post(`/admin/topup-requests/${created.id}/approve`).set(admin.auth).send({ amount: 45 }).expect(204);
    expect(await balance()).toBe('45.000');
    await t.http().post(`/admin/topup-requests/${(await request(10)).body.id}/approve`).set(admin.auth).send({ amount: -5 }).expect(400);
    expect(await balance()).toBe('45.000');
  });

  it('never credits the same request twice', async () => {
    const created = (await request(20)).body;
    const results = await Promise.all([1, 2, 3].map(() => t.http().post(`/admin/topup-requests/${created.id}/approve`).set(admin.auth).send({})));
    expect(results.filter((r) => r.status === 204)).toHaveLength(1);
    expect(results.filter((r) => r.body.code === 'topup_reviewed')).toHaveLength(2);
    expect(await balance()).toBe('20.000');
    expect((await t.http().post(`/admin/topup-requests/${created.id}/reject`).set(admin.auth).send({ reason: 'تم بالخطأ' })).body.code).toBe('topup_reviewed');
  });

  it('can be rejected with a reason, crediting nothing', async () => {
    const created = (await request(30)).body;
    await t.http().post(`/admin/topup-requests/${created.id}/reject`).set(admin.auth).send({ reason: 'x' }).expect(400);
    await t.http().post(`/admin/topup-requests/${created.id}/reject`).set(admin.auth).send({ reason: 'الحوالة ما وصلت' }).expect(204);
    expect(await balance()).toBe('0.000');
    expect(await notes()).toContain('topup_rejected');
    expect((await t.http().get('/wallet/topup-requests').set(buyer.auth).expect(200)).body[0]).toMatchObject({ status: 'rejected', note: 'الحوالة ما وصلت' });
    expect((await t.http().post(`/admin/topup-requests/${created.id}/approve`).set(admin.auth).send({})).body.code).toBe('topup_reviewed');
  });

  it('needs the user\'s own receipt, used once, and a sensible amount', async () => {
    const mine = await receipt();
    expect((await request(10, buyer, await receipt(other))).body.code).toBe('wallet_invalid'); // someone else's photo
    expect((await request(0, buyer, mine)).body.code).toBe('wallet_invalid');
    expect((await request(5000, buyer, mine)).body.code).toBe('wallet_invalid');
    expect((await request(10, buyer, mine)).status).toBe(201);
    expect((await request(10, buyer, mine)).body.code).toBe('wallet_invalid'); // the same photo again
    // A listing photo is not a receipt.
    await t.http().post('/wallet/topup-requests').send({ amount: 10, receiptId: mine }).expect(401);
    expect(await t.prisma.topUpRequest.count()).toBe(1);
  });

  it('holds a user to three requests waiting at a time', async () => {
    for (let i = 0; i < 3; i++) expect((await request(10)).status).toBe(201);
    expect((await request(10)).body.code).toBe('topup_pending');
    expect((await request(10, other)).status).toBe(201);
  });

  it('is reviewed by admins only', async () => {
    const created = (await request(10)).body;
    await t.http().get('/admin/topup-requests').set(buyer.auth).expect(403);
    await t.http().post(`/admin/topup-requests/${created.id}/approve`).set(buyer.auth).send({}).expect(403);
    await t.http().post(`/admin/topup-requests/${created.id}/reject`).set(other.auth).send({ reason: 'لا يوجد سبب' }).expect(403);
    expect(await balance()).toBe('0.000');
  });

  describe('with card payments off', () => {
    it('refuses card payments everywhere and pays from the wallet by default', async () => {
      expect((await t.http().post('/wallet/topup').set(buyer.auth).send({ amount: 10 })).body.code).toBe('card_unavailable');
      expect(t.payments.charges).toHaveLength(0);

      // A seller, a listing, and an order to pay for.
      const seller = await t.user('+962790000163');
      await t.prisma.user.update({ where: { id: seller.id }, data: { role: 'seller', sellerStatus: 'approved', businessName: 'متجر النور' } });
      const doc = await t.prisma.upload.create({ data: { ownerId: seller.id, purpose: 'seller_document', storageKey: `k${seed++}`, mimeType: 'image/png', sizeBytes: 1 } });
      await t.prisma.sellerApplication.create({ data: { userId: seller.id, businessName: 'متجر النور', contactPhone: '0790000163', governorate: 'amman', city: 'عمّان', address: 'شارع الجامعة 12', activityType: 'عام', idDocumentId: doc.id, pickupLat: 31.95, pickupLng: 35.91, pickupAddress: 'مقابل البوابة', status: 'approved' } });
      const categoryId = (await t.http().post('/admin/categories').set(admin.auth).send({ slug: 'electronics', nameAr: 'إلكترونيات', nameEn: 'Electronics' }).expect(201)).body.id;
      const imageId = (await t.http().post('/uploads').query({ purpose: 'listing_image' }).set(seller.auth).attach('file', PNG(seed++), 'p.png').expect(201)).body.id;
      const listing = (await t.http().post('/listings').set(seller.auth).send({ categoryId, market: 'new', title: 'سماعات لاسلكية أصلية', description: 'سماعات بلوتوث جديدة مع كفالة سنة.', price: '100', city: 'عمّان', imageIds: [imageId] }).expect(201)).body;
      const addressId = (await t.http().post('/addresses').set(buyer.auth).send({ label: 'البيت', governorate: 'amman', city: 'عمّان', details: 'شارع المدينة المنورة، بناية 5', phone: '0790000099', lat: 32.04, lng: 35.91 }).expect(201)).body.id;
      const order = (await t.http().post('/orders').set(buyer.auth).send({ items: [{ listingId: listing.id, quantity: 1 }], addressId }).expect(201)).body[0];

      expect((await t.http().post(`/orders/${order.id}/pay-deposit`).set(buyer.auth).send({ method: 'card' })).body.code).toBe('card_unavailable');
      expect((await t.http().post(`/orders/${order.id}/pay-deposit`).set(buyer.auth).send({})).body.code).toBe('wallet_insufficient');

      // Transfer, confirmation, then the deposit comes out of the wallet.
      const topUp = (await request(15)).body;
      await t.http().post(`/admin/topup-requests/${topUp.id}/approve`).set(admin.auth).send({}).expect(204);
      await t.http().post(`/orders/${order.id}/pay-deposit`).set(buyer.auth).send({}).expect(200);
      expect(await balance()).toBe('5.000');
      expect(t.payments.charges).toHaveLength(0);
    });
  });
});
