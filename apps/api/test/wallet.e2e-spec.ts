import { createTestApp, type TestApp } from './helpers';

const PNG = (seed: number) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, seed)]);
type Actor = Awaited<ReturnType<TestApp['user']>>;
const HOME = { label: 'البيت', governorate: 'amman', city: 'عمّان', details: 'شارع المدينة المنورة، بناية 5', phone: '0790000099', lat: 32.0439, lng: 35.9106 };

describe('Wallet balance', () => {
  let t: TestApp;
  let admin: Actor;
  let seller: Actor;
  let buyer: Actor;
  let categoryId: string;
  let addressId: string;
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
    seller = await t.user('+962790000100');
    await t.prisma.user.update({ where: { id: seller.id }, data: { role: 'seller', sellerStatus: 'approved', businessName: 'متجر النور' } });
    const doc = await t.prisma.upload.create({ data: { ownerId: seller.id, purpose: 'seller_document', storageKey: `k${seed++}`, mimeType: 'image/png', sizeBytes: 1 } });
    await t.prisma.sellerApplication.create({
      data: { userId: seller.id, businessName: 'متجر النور', contactPhone: '+962790000100', governorate: 'amman', city: 'عمّان', address: 'شارع الجامعة 12', activityType: 'عام', idDocumentId: doc.id, pickupLat: 31.9539, pickupLng: 35.9106, pickupAddress: 'مقابل البوابة', status: 'approved' },
    });
    buyer = await t.user('+962790000101');
    categoryId = (await t.http().post('/admin/categories').set(admin.auth).send({ slug: 'electronics', nameAr: 'إلكترونيات', nameEn: 'Electronics' }).expect(201)).body.id;
    addressId = (await t.http().post('/addresses').set(buyer.auth).send(HOME).expect(201)).body.id;
  });

  const wallet = async (who: Actor = buyer) => (await t.http().get('/wallet').set(who.auth).expect(200)).body;
  const topUp = (amount: unknown, who: Actor = buyer) => t.http().post('/wallet/topup').set(who.auth).send({ amount });
  const stock = async (id: string) => (await t.prisma.listing.findUniqueOrThrow({ where: { id } })).quantity;

  /** A placed order for a 100 JOD item: deposit 10.000, remaining 94.000 (with 4.000 delivery). */
  const placed = async () => {
    const imageId = (await t.http().post('/uploads').query({ purpose: 'listing_image' }).set(seller.auth).attach('file', PNG(seed++), 'p.png').expect(201)).body.id;
    const listing = (await t.http().post('/listings').set(seller.auth).send({ categoryId, market: 'new', title: 'سماعات لاسلكية أصلية', description: 'سماعات بلوتوث جديدة مع كفالة سنة.', price: '100', city: 'عمّان', quantity: 3, imageIds: [imageId] }).expect(201)).body;
    const order = (await t.http().post('/orders').set(buyer.auth).send({ items: [{ listingId: listing.id, quantity: 1 }], addressId }).expect(201)).body[0];
    return { listingId: listing.id as string, id: order.id as string };
  };
  const pay = (id: string, what: 'deposit' | 'remaining', method?: string, who: Actor = buyer) =>
    t.http().post(`/orders/${id}/pay-${what}`).set(who.auth).send(method ? { method } : {});

  describe('topping up', () => {
    it('starts empty and grows by exactly what was charged', async () => {
      expect(await wallet()).toEqual({ balance: '0.000', transactions: [] });
      const res = await topUp(25.5).expect(200);
      expect(res.body.balance).toBe('25.500');
      expect(res.body.transactions).toEqual([expect.objectContaining({ kind: 'topup', amount: '25.500', balanceAfter: '25.500' })]);
      expect(t.payments.charges).toEqual([expect.objectContaining({ amount: '25.500', currency: 'JOD' })]);
      await topUp(4.5).expect(200);
      expect((await wallet()).balance).toBe('30.000');
      expect((await t.http().get('/me').set(buyer.auth).expect(200)).body.walletBalance).toBe('30.000');
    });

    it('credits nothing when the charge is declined', async () => {
      t.payments.declineNext = true;
      const res = await topUp(20);
      expect(res.status).toBe(402);
      expect(res.body.code).toBe('payment_failed');
      expect(await wallet()).toEqual({ balance: '0.000', transactions: [] });
    });

    it.each([0, 0.5, -10, 1000.01, 5000, 1.2345, 'ten', null])('refuses an amount of %p', async (amount) => {
      expect((await topUp(amount)).status).toBe(400);
      expect(t.payments.charges).toEqual([]);
      expect((await wallet()).balance).toBe('0.000');
    });

    it('is private to its owner and needs sign-in', async () => {
      await topUp(20).expect(200);
      expect((await wallet(seller)).balance).toBe('0.000');
      await t.http().get('/wallet').expect(401);
      await t.http().post('/wallet/topup').send({ amount: 20 }).expect(401);
      await topUp(20, admin).expect(403);
    });
  });

  describe('paying from the balance', () => {
    it('pays the deposit from the wallet without touching the card', async () => {
      await topUp(30).expect(200);
      const { id, listingId } = await placed();
      const res = await pay(id, 'deposit', 'wallet').expect(200);
      expect(res.body).toMatchObject({ status: 'deposit_paid', fundsStatus: 'held' });
      expect(await stock(listingId)).toBe(2);
      // Only the top-up went through the gateway.
      expect(t.payments.charges).toHaveLength(1);
      const w = await wallet();
      expect(w.balance).toBe('20.000');
      expect(w.transactions[0]).toMatchObject({ kind: 'payment', amount: '-10.000', balanceAfter: '20.000', orderNumber: res.body.number });
    });

    it('refuses when the balance is short, and leaves everything as it was', async () => {
      await topUp(5).expect(200);
      const { id, listingId } = await placed();
      const res = await pay(id, 'deposit', 'wallet');
      expect(res.status).toBe(402);
      expect(res.body.code).toBe('wallet_insufficient');
      expect((await wallet()).balance).toBe('5.000');
      expect(await stock(listingId)).toBe(3);
      expect((await t.http().get(`/orders/${id}`).set(buyer.auth)).body.status).toBe('pending_deposit');
      // The card still works for the same order.
      await pay(id, 'deposit').expect(200);
    });

    it('cannot spend the same balance twice at the same moment', async () => {
      await topUp(15).expect(200);
      const [a, b] = [await placed(), await placed()];
      const results = await Promise.all([pay(a.id, 'deposit', 'wallet'), pay(b.id, 'deposit', 'wallet')]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 402]);
      expect((await wallet()).balance).toBe('5.000');
      const paid = await t.prisma.order.count({ where: { status: 'deposit_paid' } });
      expect(paid).toBe(1);
    });

    it('pays the remaining amount from the wallet too', async () => {
      await topUp(200).expect(200);
      const { id } = await placed();
      await pay(id, 'deposit', 'wallet').expect(200);
      expect((await pay(id, 'remaining', 'wallet').expect(200)).body.remainingPaidVia).toBe('online');
      expect((await wallet()).balance).toBe('96.000'); // 200 − 10 − 94
      expect((await pay(id, 'remaining', 'wallet')).body.code).toBe('order_state_invalid');
      expect((await wallet()).balance).toBe('96.000');
    });

    it('leaves the remaining amount unpaid when the balance is short', async () => {
      await topUp(20).expect(200);
      const { id } = await placed();
      await pay(id, 'deposit', 'wallet').expect(200);
      expect((await pay(id, 'remaining', 'wallet')).body.code).toBe('wallet_insufficient');
      expect((await t.http().get(`/orders/${id}`).set(buyer.auth)).body.remainingPaidVia).toBeNull();
      expect((await wallet()).balance).toBe('10.000');
    });

    it('rejects an unknown payment method', async () => {
      const { id } = await placed();
      await pay(id, 'deposit', 'gold').expect(400);
    });
  });

  describe('refunds', () => {
    it('returns wallet payments to the wallet, and card payments to the card', async () => {
      await topUp(50).expect(200);
      const { id, listingId } = await placed();
      await pay(id, 'deposit', 'wallet').expect(200);
      await pay(id, 'remaining').expect(200); // by card
      await t.http().post(`/orders/${id}/cancel`).set(buyer.auth).send({ reason: 'غيّرت رأيي' }).expect(200);

      const w = await wallet();
      expect(w.balance).toBe('50.000');
      expect(w.transactions[0]).toMatchObject({ kind: 'refund', amount: '10.000', balanceAfter: '50.000' });
      expect(t.payments.refunds).toEqual([expect.objectContaining({ amount: '94.000' })]);
      expect(await stock(listingId)).toBe(3);
    });

    it('returns the deposit to the wallet when the seller cancels', async () => {
      await topUp(10).expect(200);
      const { id } = await placed();
      await pay(id, 'deposit', 'wallet').expect(200);
      expect((await wallet()).balance).toBe('0.000');
      await t.http().post(`/orders/${id}/cancel`).set(seller.auth).send({ reason: 'القطعة تالفة' }).expect(200);
      expect((await wallet()).balance).toBe('10.000');
    });
  });

  describe('admin adjustments', () => {
    const adjust = (userId: string, body: object, who: Actor = admin) => t.http().post(`/admin/users/${userId}/wallet`).set(who.auth).send(body);

    it('adds and takes money with a written reason, visible to the user', async () => {
      await adjust(buyer.id, { amount: 54, reason: 'رد كاش لطلب مرتجع' }).expect(200).then((r) => expect(r.body.walletBalance).toBe('54.000'));
      expect((await wallet()).transactions[0]).toMatchObject({ kind: 'adjustment', amount: '54.000', note: 'رد كاش لطلب مرتجع' });
      await adjust(buyer.id, { amount: -4, reason: 'تصحيح مبلغ زائد' }).expect(200);
      expect((await wallet()).balance).toBe('50.000');
    });

    it('never takes a balance below zero, and needs a reason and an admin', async () => {
      expect((await adjust(buyer.id, { amount: -1, reason: 'تصحيح مبلغ زائد' })).body.code).toBe('wallet_insufficient');
      await adjust(buyer.id, { amount: 10 }).expect(400);
      await adjust(buyer.id, { amount: 0, reason: 'سبب للتجربة' }).expect(400);
      await adjust(buyer.id, { amount: 10, reason: 'سبب للتجربة' }, buyer).expect(403);
      await adjust('00000000-0000-4000-8000-000000000000', { amount: 10, reason: 'سبب للتجربة' }).expect(404);
      expect((await wallet()).balance).toBe('0.000');
    });
  });
});
