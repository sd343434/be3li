import { OrdersService } from '../src/orders/orders.service';
import { createTestApp, type TestApp } from './helpers';

const PNG = (seed: number) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, seed)]);
type Actor = Awaited<ReturnType<TestApp['user']>>;

// Seller pickup in Amman; the buyer's address is about 10 km away.
const PICKUP = { lat: 31.9539, lng: 35.9106 };
const HOME = { label: 'البيت', governorate: 'amman', city: 'عمّان', details: 'شارع المدينة المنورة، بناية 5', phone: '0790000099', lat: 32.0439, lng: 35.9106 };

describe('Cart, orders, deposit and payments', () => {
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

  const makeSeller = async (phone: string, businessName: string) => {
    const actor = await t.user(phone);
    await t.prisma.user.update({ where: { id: actor.id }, data: { role: 'seller', sellerStatus: 'approved', businessName } });
    const doc = await t.prisma.upload.create({ data: { ownerId: actor.id, purpose: 'seller_document', storageKey: `k${seed++}`, mimeType: 'image/png', sizeBytes: 1 } });
    await t.prisma.sellerApplication.create({
      data: { userId: actor.id, businessName, contactPhone: phone, governorate: 'amman', city: 'عمّان', address: 'شارع الجامعة 12', activityType: 'عام', idDocumentId: doc.id, pickupLat: PICKUP.lat, pickupLng: PICKUP.lng, pickupAddress: 'مقابل البوابة', status: 'approved' },
    });
    return actor;
  };

  const listing = async (over: object = {}, who: Actor = seller) => {
    const imageId = (await t.http().post('/uploads').query({ purpose: 'listing_image' }).set(who.auth).attach('file', PNG(seed++), 'p.png').expect(201)).body.id;
    return (
      await t.http().post('/listings').set(who.auth).send({
        categoryId, market: 'new', title: 'سماعات لاسلكية أصلية', description: 'سماعات بلوتوث جديدة مع كفالة سنة.', price: '100', city: 'عمّان', quantity: 3, imageIds: [imageId], ...over,
      }).expect(201)
    ).body;
  };

  beforeEach(async () => {
    await t.resetDb();
    admin = await t.user('+962790000001', 'admin');
    seller = await makeSeller('+962790000070', 'متجر النور');
    buyer = await t.user('+962790000071');
    categoryId = (await t.http().post('/admin/categories').set(admin.auth).send({ slug: 'electronics', nameAr: 'إلكترونيات', nameEn: 'Electronics' }).expect(201)).body.id;
    addressId = (await t.http().post('/addresses').set(buyer.auth).send(HOME).expect(201)).body.id;
  });

  const place = async (listingId: string, quantity = 1, who: Actor = buyer, address = addressId) =>
    t.http().post('/orders').set(who.auth).send({ items: [{ listingId, quantity }], addressId: address });
  const act = (who: Actor, id: string, action: string, body: object = {}) => t.http().post(`/orders/${id}/${action}`).set(who.auth).send(body);
  const adminAct = (id: string, action: string, body: object) => t.http().post(`/admin/orders/${id}/${action}`).set(admin.auth).send(body);
  const stock = async (id: string) => (await t.prisma.listing.findUniqueOrThrow({ where: { id } })).quantity;
  const order = async (id: string, who: Actor = buyer) => (await t.http().get(`/orders/${id}`).set(who.auth).expect(200)).body;
  const notes = async (who: Actor) => (await t.http().get('/notifications').set(who.auth).expect(200)).body.items;

  /** Order placed and deposit paid. */
  const confirmed = async (over: object = {}, quantity = 1) => {
    const l = await listing(over);
    const o = (await place(l.id, quantity).then((r) => (expect(r.status).toBe(201), r))).body[0];
    await act(buyer, o.id, 'pay-deposit').expect(200);
    return { l, id: o.id as string };
  };
  /** All the way to the buyer's door. */
  const delivered = async () => {
    const c = await confirmed();
    await act(seller, c.id, 'seller-confirm').expect(200);
    for (const status of ['picked_up', 'out_for_delivery', 'delivered']) await adminAct(c.id, 'advance', { status }).expect(200);
    return c;
  };

  describe('addresses and cart', () => {
    it('keeps addresses private to their owner and normalises the phone', async () => {
      const mine = (await t.http().get('/addresses').set(buyer.auth).expect(200)).body;
      expect(mine).toHaveLength(1);
      expect(mine[0].phone).toBe('+962790000099');
      expect((await t.http().get('/addresses').set(seller.auth)).body).toEqual([]);
      await t.http().delete(`/addresses/${addressId}`).set(seller.auth).expect(204);
      expect((await t.http().get('/addresses').set(buyer.auth)).body).toHaveLength(1);
      await t.http().post('/addresses').set(buyer.auth).send({ ...HOME, lat: 200 }).expect(400);
      await t.http().post('/addresses').set(buyer.auth).send({ ...HOME, governorate: 'atlantis' }).expect(400);
      await t.http().post('/addresses').set(buyer.auth).send({ ...HOME, governorate: undefined }).expect(400);
      expect((await t.http().post('/addresses').set(buyer.auth).send({ ...HOME, phone: '123' })).body.code).toBe('phone_invalid');
    });

    it('adds, updates and removes cart items, and flags ones that became unavailable', async () => {
      const l = await listing();
      await t.http().put(`/cart/${l.id}`).set(buyer.auth).send({ quantity: 2 }).expect(204);
      await t.http().put(`/cart/${l.id}`).set(buyer.auth).send({ quantity: 3 }).expect(204);
      let cart = (await t.http().get('/cart').set(buyer.auth).expect(200)).body;
      expect(cart).toEqual([expect.objectContaining({ quantity: 3, available: true, listing: expect.objectContaining({ id: l.id }) })]);
      expect((await t.http().put(`/cart/${l.id}`).set(buyer.auth).send({ quantity: 4 })).body.code).toBe('out_of_stock');

      await t.http().post(`/admin/listings/${l.id}/hide`).set(admin.auth).send({ reason: 'صور مش واضحة' }).expect(200);
      cart = (await t.http().get('/cart').set(buyer.auth)).body;
      expect(cart[0].available).toBe(false);
      await t.http().delete(`/cart/${l.id}`).set(buyer.auth).expect(204);
      expect((await t.http().get('/cart').set(buyer.auth)).body).toEqual([]);
    });

    it('does not let a seller put their own listing in the cart', async () => {
      const l = await listing();
      const res = await t.http().put(`/cart/${l.id}`).set(seller.auth).send({ quantity: 1 });
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('own_listing');
    });
  });

  describe('pricing', () => {
    it('quotes deposit now, remaining later, and a delivery fee by distance', async () => {
      const l = await listing({ price: '45.500' });
      const quote = (await t.http().post('/checkout/quote').set(buyer.auth).send({ items: [{ listingId: l.id, quantity: 2 }], addressId }).expect(200)).body;
      const line = quote.orders[0];
      expect(line.distanceKm).toBeCloseTo(10, 0);
      // 1.5 base + 0.25 × 10 km = 4.000
      expect(line).toMatchObject({ sellerName: 'متجر النور', itemsTotal: '91.000', deliveryFee: '4.000', depositPercent: 10, depositAmount: '9.100', remainingAmount: '85.900', delivery: true });
      expect(line.items).toEqual([expect.objectContaining({ title: 'سماعات لاسلكية أصلية', quantity: 2, unitPrice: '45.500', lineTotal: '91.000' })]);
      expect(quote).toMatchObject({ depositTotal: '9.100', remainingTotal: '85.900' });
    });

    it('charges no delivery fee when the listing has no be3li delivery', async () => {
      const l = await listing({ deliveryEnabled: false });
      const quote = (await t.http().post('/checkout/quote').set(buyer.auth).send({ items: [{ listingId: l.id, quantity: 1 }], addressId }).expect(200)).body;
      expect(quote.orders[0]).toMatchObject({ delivery: false, deliveryFee: '0.000', distanceKm: null, depositAmount: '10.000', remainingAmount: '90.000' });
    });

    it('uses the rates the admin team set, for new orders only', async () => {
      const first = await confirmed();
      await t.http().patch('/admin/settings').set(admin.auth).send({ depositPercent: 20, commissionPercent: 5, deliveryBaseFee: 2, deliveryFeePerKm: 0.5 }).expect(200);
      const l = await listing();
      const o = (await place(l.id)).body[0];
      expect(o).toMatchObject({ depositPercent: 20, depositAmount: '20.000', deliveryFee: '7.000', remainingAmount: '87.000' });
      // The earlier order keeps the numbers it was placed with.
      expect(await order(first.id)).toMatchObject({ depositPercent: 10, depositAmount: '10.000', deliveryFee: '4.000' });
      expect((await order(o.id, seller).catch(() => null))).toBeNull();
    });

    it('charges one fixed delivery fee, whatever the distance, when the admin team chooses that', async () => {
      await t.http().patch('/admin/settings').set(admin.auth).send({ deliveryFeeMode: 'fixed', deliveryFixedFee: 2.5 }).expect(200);
      const l = await listing();
      const far = (await t.http().post('/addresses').set(buyer.auth).send({ ...HOME, label: 'إربد', lat: 32.5556, lng: 35.85 }).expect(201)).body.id;
      for (const address of [addressId, far]) {
        const quote = (await t.http().post('/checkout/quote').set(buyer.auth).send({ items: [{ listingId: l.id, quantity: 1 }], addressId: address }).expect(200)).body;
        expect(quote.orders[0]).toMatchObject({ deliveryFee: '2.500', remainingAmount: '92.500' });
      }
      expect((await t.http().get('/settings').expect(200)).body.deliveryFeeMode).toBe('fixed');
      // Back to pricing by distance.
      await t.http().patch('/admin/settings').set(admin.auth).send({ deliveryFeeMode: 'distance' }).expect(200);
      const quote = (await t.http().post('/checkout/quote').set(buyer.auth).send({ items: [{ listingId: l.id, quantity: 1 }], addressId: far }).expect(200)).body;
      expect(Number(quote.orders[0].deliveryFee)).toBeGreaterThan(15);
      expect((await t.http().patch('/admin/settings').set(admin.auth).send({ deliveryFeeMode: 'free' })).status).toBe(400);
    });

    it("uses a seller's own commission rate when one is set, and the general rate otherwise", async () => {
      await t.http().patch('/admin/settings').set(admin.auth).send({ commissionPercent: 5 }).expect(200);
      const other = await makeSeller('+962790000075', 'متجر ثاني');
      const setRate = (id: string, percent: number | null) => t.http().patch(`/admin/sellers/${id}/commission`).set(admin.auth).send({ percent });
      expect((await setRate(seller.id, 12).expect(200)).body.commissionPercent).toBe(12);

      const [mine, theirs] = [await listing(), await listing({ title: 'كنبة زاوية مودرن', description: 'كنبة زاوية قماش تركي لون بيج.' }, other)];
      const orders = (await t.http().post('/orders').set(buyer.auth).send({ items: [{ listingId: mine.id, quantity: 1 }, { listingId: theirs.id, quantity: 1 }], addressId }).expect(201)).body;
      for (const o of orders) await act(buyer, o.id, 'pay-deposit').expect(200);
      expect(await order(orders[0].id, seller)).toMatchObject({ commissionAmount: '12.000', sellerPayout: '88.000' });
      expect(await order(orders[1].id, other)).toMatchObject({ commissionAmount: '5.000', sellerPayout: '95.000' });

      // Changing or clearing the rate affects new orders only.
      await setRate(seller.id, null).expect(200);
      expect(await order(orders[0].id, seller)).toMatchObject({ commissionAmount: '12.000' });
      const next = (await place((await listing()).id)).body[0];
      await act(buyer, next.id, 'pay-deposit').expect(200);
      expect((await order(next.id, seller)).commissionAmount).toBe('5.000');
    });

    it('lets only admins set a seller commission, within limits, and only for sellers', async () => {
      const url = `/admin/sellers/${seller.id}/commission`;
      await t.http().patch(url).set(seller.auth).send({ percent: 0 }).expect(403);
      await t.http().patch(url).set(admin.auth).send({ percent: 60 }).expect(400);
      await t.http().patch(url).set(admin.auth).send({ percent: -1 }).expect(400);
      await t.http().patch(url).set(admin.auth).send({}).expect(400);
      await t.http().patch(`/admin/sellers/${buyer.id}/commission`).set(admin.auth).send({ percent: 5 }).expect(404);
      // 0% is a real rate, different from "use the general one".
      expect((await t.http().patch(url).set(admin.auth).send({ percent: 0 }).expect(200)).body.commissionPercent).toBe(0);
    });

    it('rejects settings that make no sense', async () => {
      for (const bad of [{ depositPercent: 0 }, { depositPercent: 101 }, { commissionPercent: -1 }, { commissionPercent: 80 }, { deliveryFeePerKm: -0.1 }]) {
        expect((await t.http().patch('/admin/settings').set(admin.auth).send(bad)).body.code).toBe('settings_invalid');
      }
      await t.http().patch('/admin/settings').set(buyer.auth).send({ depositPercent: 50 }).expect(403);
      await t.http().get('/admin/settings').set(buyer.auth).expect(403);
      expect((await t.http().get('/admin/settings').set(admin.auth).expect(200)).body).toMatchObject({ depositPercent: 10, commissionPercent: 0 });
    });
  });

  describe('placing an order', () => {
    it('puts items from the same seller in one order with a single delivery fee, and empties the cart', async () => {
      const [a, b] = [await listing(), await listing({ title: 'شاحن سريع أصلي', price: '20' })];
      await t.http().put(`/cart/${a.id}`).set(buyer.auth).send({ quantity: 1 }).expect(204);
      const items = [{ listingId: a.id, quantity: 1 }, { listingId: b.id, quantity: 2 }];
      const quote = (await t.http().post('/checkout/quote').set(buyer.auth).send({ items, addressId }).expect(200)).body;
      expect(quote.orders).toHaveLength(1);
      expect(quote.orders[0]).toMatchObject({ itemsTotal: '140.000', deliveryFee: '4.000', depositAmount: '14.000', remainingAmount: '130.000' });

      const res = await t.http().post('/orders').set(buyer.auth).send({ items, addressId });
      expect(res.status).toBe(201);
      expect(res.body).toHaveLength(1);
      const order = res.body[0];
      expect(order).toMatchObject({ status: 'pending_deposit', fundsStatus: 'none', itemsTotal: '140.000', deliveryFee: '4.000', address: expect.objectContaining({ city: 'عمّان' }) });
      expect(order.items.map((i: { title: string; quantity: number }) => [i.title, i.quantity])).toEqual([['سماعات لاسلكية أصلية', 1], ['شاحن سريع أصلي', 2]]);
      expect(order.number).toBeGreaterThanOrEqual(1001);
      expect((await t.http().get('/cart').set(buyer.auth)).body).toEqual([]);
      // Nothing is reserved and the seller sees nothing until the deposit is paid.
      expect(await stock(a.id)).toBe(3);
      expect((await t.http().get('/seller/orders').set(seller.auth).expect(200)).body).toEqual([]);
      await t.http().get(`/orders/${order.id}`).set(seller.auth).expect(404);
      expect(t.payments.charges).toEqual([]);

      // One deposit confirms the whole order and takes both items out of stock.
      await act(buyer, order.id, 'pay-deposit').expect(200);
      expect(t.payments.charges.map((c) => c.amount)).toEqual(['14.000']);
      expect([await stock(a.id), await stock(b.id)]).toEqual([2, 1]);
      // Cancelling gives both back.
      await act(buyer, order.id, 'cancel', { reason: 'غيّرت رأيي' }).expect(200);
      expect([await stock(a.id), await stock(b.id)]).toEqual([3, 3]);
    });

    it('makes separate orders for different sellers, each with its own delivery', async () => {
      const other = await makeSeller('+962790000074', 'متجر ثاني');
      const [a, b] = [await listing(), await listing({ title: 'كنبة زاوية مودرن', description: 'كنبة زاوية قماش تركي لون بيج.', price: '200' }, other)];
      const res = await t.http().post('/orders').set(buyer.auth).send({ items: [{ listingId: a.id, quantity: 1 }, { listingId: b.id, quantity: 1 }], addressId }).expect(201);
      expect(res.body).toHaveLength(2);
      expect(res.body.map((o: { seller: { businessName: string }; deliveryFee: string }) => [o.seller.businessName, o.deliveryFee])).toEqual([['متجر النور', '4.000'], ['متجر ثاني', '4.000']]);
    });

    it('keeps items the buyer collects from the seller apart from delivered ones', async () => {
      const [a, b] = [await listing(), await listing({ title: 'طاولة مكتب خشب', description: 'طاولة مكتب خشب زان مع درجين.', deliveryEnabled: false })];
      const res = await t.http().post('/orders').set(buyer.auth).send({ items: [{ listingId: a.id, quantity: 1 }, { listingId: b.id, quantity: 1 }], addressId }).expect(201);
      expect(res.body.map((o: { delivery: boolean; deliveryFee: string }) => [o.delivery, o.deliveryFee])).toEqual([[true, '4.000'], [false, '0.000']]);
    });

    it('does not reserve part of an order when one item ran out', async () => {
      const [a, b] = [await listing(), await listing({ title: 'شاحن سريع أصلي', quantity: 1 })];
      const order = (await t.http().post('/orders').set(buyer.auth).send({ items: [{ listingId: a.id, quantity: 2 }, { listingId: b.id, quantity: 1 }], addressId }).expect(201)).body[0];
      await t.prisma.listing.update({ where: { id: b.id }, data: { quantity: 0 } });
      const res = await act(buyer, order.id, 'pay-deposit');
      expect(res.body.code).toBe('out_of_stock');
      expect(await stock(a.id)).toBe(3);
      expect(t.payments.charges).toEqual([]);
    });

    it('cancels an order whose deposit is not paid within 30 minutes', async () => {
      const l = await listing();
      const o = (await place(l.id)).body[0];
      const due = new Date(o.depositDueAt).getTime() - Date.now();
      expect(due).toBeGreaterThan(29 * 60 * 1000);
      expect(due).toBeLessThanOrEqual(30 * 60 * 1000);

      const orders = t.app.get(OrdersService);
      // Still inside the window: nothing happens.
      expect(await orders.expireUnpaid(new Date(Date.now() + 29 * 60 * 1000))).toBe(0);
      expect((await order(o.id)).status).toBe('pending_deposit');

      expect(await orders.expireUnpaid(new Date(Date.now() + 31 * 60 * 1000))).toBe(1);
      expect(await order(o.id)).toMatchObject({ status: 'cancelled', cancelledBy: 'system', fundsStatus: 'none' });
      expect((await notes(buyer))[0]).toMatchObject({ type: 'order_update', data: { status: 'cancelled', orderId: o.id } });
      expect((await act(buyer, o.id, 'pay-deposit')).body.code).toBe('order_state_invalid');
      expect(t.payments.charges).toEqual([]);
      expect(await stock(l.id)).toBe(3);
    });

    it('refuses a deposit that arrives after the window, even before the sweep runs', async () => {
      const l = await listing();
      const o = (await place(l.id)).body[0];
      await t.prisma.order.update({ where: { id: o.id }, data: { depositDueAt: new Date(Date.now() - 1000) } });
      const res = await act(buyer, o.id, 'pay-deposit');
      expect(res.status).toBe(409);
      expect(t.payments.charges).toEqual([]);
      expect((await order(o.id)).status).toBe('cancelled');
    });

    it('never expires an order whose deposit was paid', async () => {
      const { id } = await confirmed();
      expect(await t.app.get(OrdersService).expireUnpaid(new Date(Date.now() + 24 * 60 * 60 * 1000))).toBe(0);
      expect((await order(id)).status).toBe('deposit_paid');
    });

    it('refuses buying your own listing, real estate, hidden or missing listings, and too many', async () => {
      const l = await listing();
      expect((await place(l.id, 1, seller, (await t.http().post('/addresses').set(seller.auth).send(HOME)).body.id)).body.code).toBe('own_listing');
      expect((await place(l.id, 4)).body.code).toBe('out_of_stock');
      expect((await place('00000000-0000-4000-8000-000000000000')).status).toBe(404);
      await t.http().post(`/admin/listings/${l.id}/hide`).set(admin.auth).send({ reason: 'صور مش واضحة' }).expect(200);
      expect((await place(l.id)).status).toBe(404);
      expect(await t.prisma.order.count()).toBe(0);
    });

    it('needs an address that belongs to the buyer', async () => {
      const l = await listing();
      const other = await t.user('+962790000072');
      const theirs = (await t.http().post('/addresses').set(other.auth).send(HOME).expect(201)).body.id;
      expect((await place(l.id, 1, buyer, theirs)).body.code).toBe('address_invalid');
      await t.http().post('/orders').set(buyer.auth).send({ items: [], addressId }).expect(400);
      await t.http().post('/orders').send({}).expect(401);
    });
  });

  describe('the deposit', () => {
    it('charges exactly the deposit, confirms the order, reserves stock and tells both sides', async () => {
      const { l, id } = await confirmed({ price: '45.500' }, 2);
      expect(t.payments.charges).toEqual([expect.objectContaining({ amount: '9.100', currency: 'JOD' })]);
      expect(await order(id)).toMatchObject({ status: 'deposit_paid', fundsStatus: 'held', remainingPaidVia: null });
      expect(await stock(l.id)).toBe(1);
      const incoming = (await t.http().get('/seller/orders').set(seller.auth).expect(200)).body;
      expect(incoming).toHaveLength(1);
      expect(incoming[0].buyer.phone).toBe('+962790000071');
      expect((await notes(seller))[0]).toMatchObject({ type: 'order_update', data: { status: 'deposit_paid', orderId: id } });
      expect((await notes(buyer))[0]).toMatchObject({ type: 'order_update', data: { status: 'deposit_paid' } });
    });

    it('cannot be paid twice, even with two taps at once', async () => {
      const l = await listing();
      const o = (await place(l.id)).body[0];
      const results = await Promise.all([act(buyer, o.id, 'pay-deposit'), act(buyer, o.id, 'pay-deposit')]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(await stock(l.id)).toBe(2);
      // Whatever was charged beyond one deposit was refunded.
      expect(t.payments.charges.length - t.payments.refunds.length).toBe(1);
      expect((await act(buyer, o.id, 'pay-deposit')).body.code).toBe('order_state_invalid');
    });

    it('leaves the order unconfirmed and the stock untouched when the payment is declined', async () => {
      const l = await listing();
      const o = (await place(l.id)).body[0];
      t.payments.declineNext = true;
      const res = await act(buyer, o.id, 'pay-deposit');
      expect(res.status).toBe(402);
      expect(res.body.code).toBe('payment_failed');
      expect(await order(o.id)).toMatchObject({ status: 'pending_deposit', fundsStatus: 'none' });
      expect(await stock(l.id)).toBe(3);
      await act(buyer, o.id, 'pay-deposit').expect(200); // a second try works
    });

    it('gives the last unit to whoever pays first', async () => {
      const l = await listing({ quantity: 1 });
      const other = await t.user('+962790000072');
      const otherAddress = (await t.http().post('/addresses').set(other.auth).send(HOME).expect(201)).body.id;
      const mine = (await place(l.id)).body[0];
      const theirs = (await place(l.id, 1, other, otherAddress)).body[0];
      const results = await Promise.all([act(buyer, mine.id, 'pay-deposit'), act(other, theirs.id, 'pay-deposit')]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(results.find((r) => r.status === 409)!.body.code).toBe('out_of_stock');
      expect(await stock(l.id)).toBe(0);
      expect(t.payments.charges).toHaveLength(1);
      // Sold out: the listing leaves the market.
      expect((await t.http().get('/listings').expect(200)).body.total).toBe(0);
    });

    it("only the buyer can pay, and only their own order", async () => {
      const l = await listing();
      const o = (await place(l.id)).body[0];
      const other = await t.user('+962790000072');
      await act(other, o.id, 'pay-deposit').expect(404);
      await act(seller, o.id, 'pay-deposit').expect(404);
      expect(t.payments.charges).toEqual([]);
    });
  });

  describe('fulfilment', () => {
    it('moves through seller → courier → delivered, collecting the remaining amount on delivery', async () => {
      const { id } = await confirmed();
      // Delivery steps cannot be skipped, and the seller must confirm first.
      expect((await adminAct(id, 'advance', { status: 'picked_up' })).body.code).toBe('order_state_invalid');
      await act(buyer, id, 'seller-confirm').expect(403);
      await act(seller, id, 'seller-confirm').expect(200);
      expect((await adminAct(id, 'advance', { status: 'delivered' })).body.code).toBe('order_state_invalid');
      await adminAct(id, 'advance', { status: 'picked_up' }).expect(200);
      await adminAct(id, 'advance', { status: 'out_for_delivery' }).expect(200);
      await t.http().post(`/admin/orders/${id}/advance`).set(seller.auth).send({ status: 'delivered' }).expect(403);
      const res = await adminAct(id, 'advance', { status: 'delivered' }).expect(200);
      expect(res.body).toMatchObject({ status: 'delivered', remainingPaidVia: 'cod', fundsStatus: 'held' });
      expect(res.body.events.map((e: { status: string }) => e.status)).toEqual(['pending_deposit', 'deposit_paid', 'seller_confirmed', 'picked_up', 'out_for_delivery', 'delivered']);
      const cod = await t.prisma.payment.findFirstOrThrow({ where: { orderId: id, provider: 'cod' } });
      expect(cod.amount.toFixed(3)).toBe('94.000'); // 90 + 4 delivery
    });

    it('lets the buyer pay the remaining amount online once, so nothing is collected in cash', async () => {
      const { id } = await confirmed();
      await act(seller, id, 'pay-remaining').expect(404);
      const paid = await act(buyer, id, 'pay-remaining').expect(200);
      expect(paid.body.remainingPaidVia).toBe('online');
      expect(t.payments.charges.map((c) => c.amount)).toEqual(['10.000', '94.000']);
      expect((await act(buyer, id, 'pay-remaining')).body.code).toBe('order_state_invalid');

      await act(seller, id, 'seller-confirm');
      for (const status of ['picked_up', 'out_for_delivery', 'delivered']) await adminAct(id, 'advance', { status }).expect(200);
      expect(await t.prisma.payment.count({ where: { orderId: id, provider: 'cod' } })).toBe(0);
    });

    it('for a listing without be3li delivery, the seller hands the goods over directly', async () => {
      const { id } = await confirmed({ deliveryEnabled: false });
      expect((await adminAct(id, 'advance', { status: 'picked_up' })).body.code).toBe('order_state_invalid');
      expect((await act(seller, id, 'hand-over')).body.code).toBe('order_state_invalid'); // must confirm readiness first
      await act(seller, id, 'seller-confirm').expect(200);
      await act(buyer, id, 'hand-over').expect(403);
      expect((await act(seller, id, 'hand-over').expect(200)).body).toMatchObject({ status: 'delivered', remainingPaidVia: 'cod' });
    });
  });

  describe('receiving the order', () => {
    it('releases the money to the seller only when the buyer confirms receipt as described', async () => {
      await t.http().patch('/admin/settings').set(admin.auth).send({ commissionPercent: 5 }).expect(200);
      const { id } = await delivered();
      expect(await order(id)).toMatchObject({ status: 'delivered', fundsStatus: 'held' });
      await act(seller, id, 'confirm-received').expect(403);
      const done = await act(buyer, id, 'confirm-received').expect(200);
      expect(done.body).toMatchObject({ status: 'completed', fundsStatus: 'released' });
      expect((await act(buyer, id, 'confirm-received')).body.code).toBe('order_state_invalid');

      // The seller sees the commission and what they receive; the buyer does not.
      expect(await order(id, seller)).toMatchObject({ commissionAmount: '5.000', sellerPayout: '95.000' });
      const buyerView = await order(id);
      expect(buyerView.commissionAmount).toBeUndefined();
      expect(buyerView.sellerPayout).toBeUndefined();
      expect((await notes(seller))[0].data.status).toBe('completed');
    });

    it('cannot be confirmed before delivery', async () => {
      const { id } = await confirmed();
      expect((await act(buyer, id, 'confirm-received')).body.code).toBe('order_state_invalid');
      expect((await act(buyer, id, 'report-issue', { reason: 'ما وصل الطلب' })).body.code).toBe('order_state_invalid');
    });

    it('keeps the money held when the buyer reports a problem, until the admin team decides', async () => {
      const { l, id } = await delivered();
      await act(seller, id, 'report-issue', { reason: 'سبب للتجربة' }).expect(403);
      await act(buyer, id, 'report-issue', {}).expect(400);
      const flagged = await act(buyer, id, 'report-issue', { reason: 'المنتج مختلف عن الصور' }).expect(200);
      expect(flagged.body).toMatchObject({ status: 'delivered', fundsStatus: 'held', issueReason: 'المنتج مختلف عن الصور' });
      const issues = (await t.http().get('/admin/orders').query({ status: 'issues' }).set(admin.auth).expect(200)).body;
      expect(issues.items.map((o: { id: string }) => o.id)).toEqual([id]);

      await t.http().post(`/admin/orders/${id}/resolve`).set(buyer.auth).send({ outcome: 'returned', reason: 'سبب للتجربة' }).expect(403);
      const returned = await adminAct(id, 'resolve', { outcome: 'returned', reason: 'المنتج مش مطابق للإعلان' }).expect(200);
      expect(returned.body).toMatchObject({ status: 'returned', fundsStatus: 'refunded' });
      // The deposit paid online goes back; the stock returns to the listing.
      expect(t.payments.refunds).toEqual([expect.objectContaining({ amount: '10.000' })]);
      expect(await stock(l.id)).toBe(3);
      expect((await adminAct(id, 'resolve', { outcome: 'completed', reason: 'محاولة ثانية' })).body.code).toBe('order_state_invalid');
    });

    it('lets the admin team complete an order the buyer never confirmed', async () => {
      const { id } = await delivered();
      await adminAct(id, 'resolve', { outcome: 'completed' }).expect(400); // a reason is required
      expect((await adminAct(id, 'resolve', { outcome: 'completed', reason: 'المشتري استلم وما أكّد' }).expect(200)).body).toMatchObject({ status: 'completed', fundsStatus: 'released' });
    });
  });

  describe('cancelling', () => {
    it('before paying: nothing to refund', async () => {
      const l = await listing();
      const o = (await place(l.id)).body[0];
      await act(buyer, o.id, 'cancel', {}).expect(400);
      expect((await act(buyer, o.id, 'cancel', { reason: 'غيّرت رأيي' }).expect(200)).body).toMatchObject({ status: 'cancelled', fundsStatus: 'none' });
      expect(t.payments.refunds).toEqual([]);
      expect(await stock(l.id)).toBe(3);
      expect((await act(buyer, o.id, 'pay-deposit')).body.code).toBe('order_state_invalid');
    });

    it('by the buyer after the deposit: full refund and the stock comes back', async () => {
      const { l, id } = await confirmed();
      await act(buyer, id, 'pay-remaining').expect(200);
      const res = await act(buyer, id, 'cancel', { reason: 'لقيت سعر أحسن' }).expect(200);
      expect(res.body).toMatchObject({ status: 'cancelled', fundsStatus: 'refunded', cancelReason: 'لقيت سعر أحسن' });
      expect(t.payments.refunds.map((r) => r.amount).sort()).toEqual(['10.000', '94.000']);
      expect(await stock(l.id)).toBe(3);
      expect((await notes(seller))[0].data.status).toBe('cancelled');
    });

    it('by the buyer is closed once the seller has prepared the goods', async () => {
      const { id } = await confirmed();
      await act(seller, id, 'seller-confirm').expect(200);
      expect((await act(buyer, id, 'cancel', { reason: 'غيّرت رأيي' })).body.code).toBe('order_state_invalid');
      expect(t.payments.refunds).toEqual([]);
    });

    it('by the seller refunds the buyer, until the goods are collected', async () => {
      const { l, id } = await confirmed();
      await act(seller, id, 'seller-confirm').expect(200);
      expect((await act(seller, id, 'cancel', { reason: 'القطعة تالفة' }).expect(200)).body).toMatchObject({ status: 'cancelled', fundsStatus: 'refunded' });
      expect(t.payments.refunds).toEqual([expect.objectContaining({ amount: '10.000' })]);
      expect(await stock(l.id)).toBe(3);

      const second = await confirmed();
      await act(seller, second.id, 'seller-confirm');
      await adminAct(second.id, 'advance', { status: 'picked_up' }).expect(200);
      expect((await act(seller, second.id, 'cancel', { reason: 'القطعة تالفة' })).body.code).toBe('order_state_invalid');
      // Past that point only the admin team can cancel, with a refund.
      expect((await adminAct(second.id, 'resolve', { outcome: 'cancelled', reason: 'تعذّر التوصيل' }).expect(200)).body).toMatchObject({ status: 'cancelled', fundsStatus: 'refunded' });
    });

    it("cannot be done by a stranger, or twice", async () => {
      const { id } = await confirmed();
      const other = await t.user('+962790000072');
      await act(other, id, 'cancel', { reason: 'سبب للتجربة' }).expect(404);
      await act(buyer, id, 'cancel', { reason: 'غيّرت رأيي' }).expect(200);
      expect((await act(buyer, id, 'cancel', { reason: 'غيّرت رأيي' })).body.code).toBe('order_state_invalid');
      expect(t.payments.refunds).toHaveLength(1);
    });
  });

  describe('who sees what', () => {
    it('shows each side their own orders only', async () => {
      const { id } = await confirmed();
      const other = await t.user('+962790000072');
      const otherSeller = await makeSeller('+962790000073', 'متجر ثاني');
      await t.http().get(`/orders/${id}`).set(other.auth).expect(404);
      await t.http().get(`/orders/${id}`).set(otherSeller.auth).expect(404);
      expect((await t.http().get('/orders').set(other.auth).expect(200)).body).toEqual([]);
      expect((await t.http().get('/seller/orders').set(otherSeller.auth).expect(200)).body).toEqual([]);
      expect((await t.http().get('/orders').set(buyer.auth)).body).toHaveLength(1);
      await t.http().get('/admin/orders').set(buyer.auth).expect(403);
      expect((await t.http().get('/admin/orders').set(admin.auth).expect(200)).body.total).toBe(1);
      await t.http().get(`/orders/${id}`).expect(401);
    });
  });
});
