import { REPORT_REASONS } from '@be3li/shared';
import { hidePhones } from '../src/community/chats.service';
import { REASONS } from '../src/community/reports.service';
import { createTestApp, type TestApp } from './helpers';

const PNG = (seed: number) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, seed)]);
type Actor = Awaited<ReturnType<TestApp['user']>>;
const PICKUP = { lat: 31.9539, lng: 35.9106 };
const HOME = { label: 'البيت', governorate: 'amman', city: 'عمّان', details: 'شارع المدينة المنورة، بناية 5', phone: '0790000099', lat: 32.0439, lng: 35.9106 };

describe('Chats, reviews, reports and the seller dashboard', () => {
  let t: TestApp;
  let admin: Actor;
  let seller: Actor;
  let buyer: Actor;
  let other: Actor;
  let listingId: string;
  let addressId: string;
  let seed = 1;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.app.close();
  });

  const publish = async (over: object = {}) => {
    const imageId = (await t.http().post('/uploads').query({ purpose: 'listing_image' }).set(seller.auth).attach('file', PNG(seed++), 'p.png').expect(201)).body.id;
    return (await t.http().post('/listings').set(seller.auth).send({ categoryId: (await t.prisma.category.findFirstOrThrow()).id, market: 'new', title: 'سماعات لاسلكية أصلية', description: 'سماعات بلوتوث جديدة مع كفالة سنة.', price: '100', city: 'عمّان', quantity: 5, imageIds: [imageId], ...over }).expect(201)).body;
  };

  beforeEach(async () => {
    await t.resetDb();
    admin = await t.user('+962790000001', 'admin');
    seller = await t.user('+962790000140');
    await t.prisma.user.update({ where: { id: seller.id }, data: { role: 'seller', sellerStatus: 'approved', businessName: 'متجر النور' } });
    const doc = await t.prisma.upload.create({ data: { ownerId: seller.id, purpose: 'seller_document', storageKey: `k${seed++}`, mimeType: 'image/png', sizeBytes: 1 } });
    await t.prisma.sellerApplication.create({ data: { userId: seller.id, businessName: 'متجر النور', contactPhone: '0790000140', governorate: 'amman', city: 'عمّان', address: 'شارع الجامعة 12', activityType: 'عام', idDocumentId: doc.id, pickupLat: PICKUP.lat, pickupLng: PICKUP.lng, pickupAddress: 'مقابل البوابة', status: 'approved' } });
    buyer = await t.user('+962790000141');
    await t.prisma.user.update({ where: { id: buyer.id }, data: { name: 'سارة' } });
    other = await t.user('+962790000142');
    await t.http().post('/admin/categories').set(admin.auth).send({ slug: 'electronics', nameAr: 'إلكترونيات', nameEn: 'Electronics' }).expect(201);
    listingId = (await publish()).id;
    addressId = (await t.http().post('/addresses').set(buyer.auth).send(HOME).expect(201)).body.id;
  });

  const start = (who: Actor = buyer, id = listingId) => t.http().post('/conversations').set(who.auth).send({ listingId: id });
  const send = (who: Actor, chatId: string, body: object) => t.http().post(`/conversations/${chatId}/messages`).set(who.auth).send(body);
  const read = (who: Actor, chatId: string) => t.http().get(`/conversations/${chatId}/messages`).set(who.auth);
  const chats = async (who: Actor) => (await t.http().get('/conversations').set(who.auth).expect(200)).body;
  const notes = async (who: Actor) => ((await t.http().get('/notifications').set(who.auth).expect(200)).body.items as { type: string }[]).map((n) => n.type);
  /** A paid order taken all the way to «completed». */
  const completedOrder = async (who: Actor = buyer, address = addressId) => {
    const order = (await t.http().post('/orders').set(who.auth).send({ items: [{ listingId, quantity: 1 }], addressId: address }).expect(201)).body[0];
    await t.http().post(`/orders/${order.id}/pay-deposit`).set(who.auth).send({}).expect(200);
    await t.http().post(`/orders/${order.id}/seller-confirm`).set(seller.auth).send({}).expect(200);
    for (const status of ['picked_up', 'out_for_delivery', 'delivered']) await t.http().post(`/admin/orders/${order.id}/advance`).set(admin.auth).send({ status }).expect(200);
    await t.http().post(`/orders/${order.id}/confirm-received`).set(who.auth).send({}).expect(200);
    return order.id as string;
  };

  describe('chats', () => {
    it('opens one chat per buyer and listing, and carries messages both ways', async () => {
      const chat = (await start().expect(200)).body;
      expect(chat).toMatchObject({ role: 'buyer', otherName: 'متجر النور', unread: false, lastMessage: null });
      expect((await start().expect(200)).body.id).toBe(chat.id);
      // The seller sees nothing until the buyer writes.
      expect(await chats(seller)).toHaveLength(0);

      await send(buyer, chat.id, { body: 'مرحبا، لسا متوفرة؟' }).expect(201);
      const forSeller = await chats(seller);
      expect(forSeller).toEqual([expect.objectContaining({ id: chat.id, role: 'seller', otherName: 'سارة', unread: true })]);
      expect((await t.http().get('/conversations/unread-count').set(seller.auth).expect(200)).body.count).toBe(1);

      const opened = (await read(seller, chat.id).expect(200)).body;
      expect(opened.messages).toEqual([expect.objectContaining({ body: 'مرحبا، لسا متوفرة؟', mine: false })]);
      expect((await chats(seller))[0].unread).toBe(false);
      await send(seller, chat.id, { body: 'أهلاً، نعم متوفرة.' }).expect(201);
      expect((await chats(buyer))[0]).toMatchObject({ unread: true, lastMessage: { body: 'أهلاً، نعم متوفرة.', mine: false } });
    });

    it('hides phone numbers, however they are written', async () => {
      const chat = (await start()).body;
      const cases = ['اتصل فيي 0791234567', 'رقمي +962 79 123 4567', 'واتس ٠٧٩١٢٣٤٥٦٧', '079-123-4567 بعد المغرب', '0 7 9 1 2 3 4 5 6 7'];
      for (const body of cases) {
        const sent = (await send(buyer, chat.id, { body }).expect(201)).body.body as string;
        expect(sent).toContain('•••');
        expect(sent.replace(/[^0-9٠-٩]/g, '').length).toBeLessThan(7);
      }
      // Prices and short numbers pass untouched.
      expect((await send(buyer, chat.id, { body: 'بدفع 95 دينار، الطابق 3، سنة 2024' })).body.body).toBe('بدفع 95 دينار، الطابق 3، سنة 2024');
      expect(hidePhones('السعر 1500 والعرض لغاية 12/2026')).toBe('السعر 1500 والعرض لغاية 12/2026');
      expect(JSON.stringify(await chats(seller))).not.toContain('+962790000141');
    });

    it('is only for the two people in it', async () => {
      const chat = (await start()).body;
      await send(buyer, chat.id, { body: 'مرحبا' }).expect(201);
      await read(other, chat.id).expect(404);
      await send(other, chat.id, { body: 'تطفّل' }).expect(404);
      await t.http().get(`/conversations/${chat.id}/messages`).expect(401);
      expect(await chats(other)).toHaveLength(0);
      // The admin team can read it, for reports.
      const seen = (await t.http().get(`/admin/conversations/${chat.id}`).set(admin.auth).expect(200)).body;
      expect(seen.messages).toEqual([expect.objectContaining({ body: 'مرحبا', sender: 'buyer' })]);
      await t.http().get(`/admin/conversations/${chat.id}`).set(seller.auth).expect(403);
    });

    it('cannot be opened on your own listing, a missing one, or with an empty message', async () => {
      expect((await start(seller)).body.code).toBe('own_listing');
      await start(buyer, '11111111-1111-4111-8111-111111111111').expect(404);
      const chat = (await start()).body;
      expect((await send(buyer, chat.id, { body: '   ' })).body.code).toBe('message_invalid');
      await send(buyer, chat.id, { body: 'x'.repeat(1001) }).expect(400);
    });

    it('carries photos that only the two of them can open', async () => {
      const chat = (await start()).body;
      const upload = async (who: Actor) => (await t.http().post('/uploads').query({ purpose: 'chat_image' }).set(who.auth).attach('file', PNG(seed++), 'c.png').expect(201)).body.id as string;
      const imageId = await upload(buyer);
      // Not shared yet: the seller cannot open it.
      await t.http().get(`/uploads/${imageId}`).set(seller.auth).expect(404);
      const sent = (await send(buyer, chat.id, { imageId }).expect(201)).body;
      expect(sent).toMatchObject({ imageId, body: '' });
      await t.http().get(`/uploads/${imageId}`).set(seller.auth).expect(200);
      await t.http().get(`/uploads/${imageId}`).set(buyer.auth).expect(200);
      await t.http().get(`/uploads/${imageId}`).set(other.auth).expect(404);
      await t.http().get(`/media/${imageId}`).expect(404); // never public
      // Someone else's upload, or a listing photo, cannot be attached.
      expect((await send(seller, chat.id, { imageId })).body.code).toBe('message_invalid');
      expect((await send(buyer, chat.id, { imageId: await upload(other) })).body.code).toBe('message_invalid');
    });

    it('notifies once per unread stretch, not once per message', async () => {
      const chat = (await start()).body;
      for (const body of ['مرحبا', 'لسا متوفرة؟', 'كم آخر سعر؟']) await send(buyer, chat.id, { body }).expect(201);
      expect((await notes(seller)).filter((n) => n === 'chat_message')).toHaveLength(1);
      await read(seller, chat.id).expect(200);
      await send(buyer, chat.id, { body: 'موجود؟' }).expect(201);
      expect((await notes(seller)).filter((n) => n === 'chat_message')).toHaveLength(2);
    });
  });

  describe('reviews', () => {
    it('lets each side rate the other once, after the order is completed', async () => {
      const orderId = await completedOrder();
      const review = await t.http().post(`/orders/${orderId}/review`).set(buyer.auth).send({ rating: 5, comment: 'بائع ممتاز، اتصل 0791234567' });
      expect(review.status).toBe(201);
      expect(review.body).toMatchObject({ rating: 5, author: 'س***' });
      expect(review.body.comment).not.toContain('0791234567');
      expect((await t.http().post(`/orders/${orderId}/review`).set(buyer.auth).send({ rating: 1 })).body.code).toBe('review_exists');
      await t.http().post(`/orders/${orderId}/review`).set(seller.auth).send({ rating: 4 }).expect(201);
      expect(await notes(seller)).toContain('review_received');

      const pub = (await t.http().get(`/sellers/${seller.id}/reviews`).expect(200)).body;
      expect(pub).toMatchObject({ average: 5, count: 1 }); // the seller's own rating of the buyer is not counted here
      expect(pub.reviews).toHaveLength(1);
      const listing = (await t.http().get(`/listings/${listingId}`).expect(200)).body;
      expect(listing.seller).toMatchObject({ rating: 5, ratingCount: 1 });
      expect((await t.http().get(`/orders/${orderId}`).set(buyer.auth).expect(200)).body.reviewed).toBe(true);
    });

    it('averages several ratings', async () => {
      const first = await completedOrder();
      await t.http().post(`/orders/${first}/review`).set(buyer.auth).send({ rating: 5 }).expect(201);
      const otherAddress = (await t.http().post('/addresses').set(other.auth).send(HOME).expect(201)).body.id;
      const second = await completedOrder(other, otherAddress);
      await t.http().post(`/orders/${second}/review`).set(other.auth).send({ rating: 2 }).expect(201);
      expect((await t.http().get(`/sellers/${seller.id}/reviews`).expect(200)).body).toMatchObject({ average: 3.5, count: 2 });
    });

    it('refuses a rating before completion, from outsiders, or out of range', async () => {
      const order = (await t.http().post('/orders').set(buyer.auth).send({ items: [{ listingId, quantity: 1 }], addressId }).expect(201)).body[0];
      await t.http().post(`/orders/${order.id}/pay-deposit`).set(buyer.auth).send({}).expect(200);
      expect((await t.http().post(`/orders/${order.id}/review`).set(buyer.auth).send({ rating: 5 })).body.code).toBe('order_state_invalid');
      const done = await completedOrder();
      await t.http().post(`/orders/${done}/review`).set(other.auth).send({ rating: 5 }).expect(404);
      for (const rating of [0, 6, 4.5]) await t.http().post(`/orders/${done}/review`).set(buyer.auth).send({ rating }).expect(400);
      expect(await t.prisma.review.count()).toBe(0);
    });
  });

  describe('reports', () => {
    const report = (who: Actor, body: object) => t.http().post('/reports').set(who.auth).send(body);

    it('uses the same reasons in the apps and the server', () => {
      expect([...REASONS]).toEqual([...REPORT_REASONS]);
    });

    it('reaches the admin team with what was reported, and can be closed', async () => {
      await report(buyer, { targetType: 'listing', targetId: listingId, reason: 'fraud', details: 'السعر مش حقيقي' }).expect(201);
      await report(buyer, { targetType: 'listing', targetId: listingId, reason: 'fraud' }).expect(201); // again: same open report
      await report(buyer, { targetType: 'user', targetId: seller.id, reason: 'spam' }).expect(201);
      const chat = (await start()).body;
      const message = (await send(seller, chat.id, { body: 'كلام مسيء' }).expect(201)).body;
      await report(buyer, { targetType: 'message', targetId: message.id, reason: 'inappropriate' }).expect(201);

      await t.http().get('/admin/reports').set(buyer.auth).expect(403);
      const open = (await t.http().get('/admin/reports').set(admin.auth).expect(200)).body;
      expect(open).toHaveLength(3);
      const listingReport = open.find((r: { targetType: string }) => r.targetType === 'listing');
      expect(listingReport).toMatchObject({ reason: 'fraud', details: 'السعر مش حقيقي', target: { label: 'سماعات لاسلكية أصلية', listingId, userId: seller.id } });
      expect(open.find((r: { targetType: string }) => r.targetType === 'message').target).toMatchObject({ label: 'كلام مسيء', conversationId: chat.id, userId: seller.id });

      const closed = (await t.http().post(`/admin/reports/${listingReport.id}/close`).set(admin.auth).send({ status: 'resolved', note: 'تم إخفاء الإعلان' }).expect(200)).body;
      expect(closed).toMatchObject({ status: 'resolved', adminNote: 'تم إخفاء الإعلان' });
      expect((await t.http().get('/admin/reports').set(admin.auth).expect(200)).body).toHaveLength(2);
      expect((await t.http().get('/admin/reports').query({ status: 'resolved' }).set(admin.auth).expect(200)).body).toHaveLength(1);
      await t.http().post(`/admin/reports/${listingReport.id}/close`).set(admin.auth).send({ status: 'dismissed' }).expect(404);
    });

    it('refuses nonsense: own things, missing things, unknown reasons, other people\'s messages', async () => {
      expect((await report(seller, { targetType: 'listing', targetId: listingId, reason: 'fraud' })).body.code).toBe('report_invalid');
      expect((await report(buyer, { targetType: 'user', targetId: buyer.id, reason: 'spam' })).body.code).toBe('report_invalid');
      expect((await report(buyer, { targetType: 'listing', targetId: listingId, reason: 'because' })).body.code).toBe('report_invalid');
      expect((await report(buyer, { targetType: 'listing', targetId: listingId, reason: 'other' })).body.code).toBe('report_invalid');
      await report(buyer, { targetType: 'listing', targetId: '11111111-1111-4111-8111-111111111111', reason: 'fraud' }).expect(404);
      const chat = (await start()).body;
      const message = (await send(buyer, chat.id, { body: 'مرحبا' })).body;
      await report(other, { targetType: 'message', targetId: message.id, reason: 'spam' }).expect(404);
      await t.http().post('/reports').send({ targetType: 'listing', targetId: listingId, reason: 'fraud' }).expect(401);
      expect(await t.prisma.report.count()).toBe(0);
    });
  });

  describe('seller dashboard', () => {
    it('adds up sales, money, orders, views and best sellers', async () => {
      await completedOrder();
      const second = (await t.http().post('/orders').set(buyer.auth).send({ items: [{ listingId, quantity: 2 }], addressId }).expect(201)).body[0];
      await t.http().post(`/orders/${second.id}/pay-deposit`).set(buyer.auth).send({}).expect(200);
      await t.http().post('/orders').set(buyer.auth).send({ items: [{ listingId, quantity: 1 }], addressId }).expect(201); // never paid: not counted
      await t.http().get(`/listings/${listingId}`).expect(200);
      await t.http().get(`/listings/${listingId}`).set(buyer.auth).expect(200);
      await t.http().get(`/listings/${listingId}`).set(seller.auth).expect(200); // the owner's own visit is not a view
      await new Promise((r) => setTimeout(r, 100));

      const d = (await t.http().get('/seller/dashboard').set(seller.auth).expect(200)).body;
      expect(d).toMatchObject({ salesTotal: '100.000', salesCount: 1, salesLast30Days: '100.000', earned: '100.000', pending: '200.000', activeListings: 1, views: 2 });
      expect(d.ordersByStatus).toEqual({ completed: 1, deposit_paid: 1 });
      expect(d.topListings).toEqual([expect.objectContaining({ listingId, title: 'سماعات لاسلكية أصلية', sold: 1, revenue: '100.000' })]);
      expect(d.rating).toEqual({ average: null, count: 0 });
    });

    it('is for approved sellers only', async () => {
      await t.http().get('/seller/dashboard').set(buyer.auth).expect(403);
      await t.http().get('/seller/dashboard').expect(401);
    });
  });
});
