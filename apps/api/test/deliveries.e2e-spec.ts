import { createTestApp, type TestApp } from './helpers';

const PNG = (seed: number) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, seed)]);
type Actor = Awaited<ReturnType<TestApp['user']>>;

const PICKUP = { lat: 31.9539, lng: 35.9106 };
const HOME = { label: 'البيت', governorate: 'amman', city: 'عمّان', details: 'شارع المدينة المنورة، بناية 5', phone: '0790000099', lat: 32.0439, lng: 35.9106 };

describe('Couriers and delivery tasks', () => {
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

  const doc = async (who: Actor = admin) => (await t.http().post('/uploads').set(who.auth).attach('file', PNG(seed++), 'd.png').expect(201)).body.id as string;

  const courierInput = async (phone: string, over: object = {}) => ({
    phone, name: 'خالد المندوب', vehicleType: 'دراجة نارية', vehiclePlate: '12-34567', idDocumentId: await doc(), licenseDocumentId: await doc(), ...over,
  });

  /** A courier the admin team created, signed in to the courier app, on shift at a given spot. */
  const courier = async (phone: string, at?: { lat: number; lng: number }) => {
    await t.http().post('/admin/couriers').set(admin.auth).send(await courierInput(phone)).expect(201);
    const actor = await t.user(phone, 'courier');
    if (at) {
      await t.http().post('/courier/availability').set(actor.auth).send({ available: true }).expect(200);
      await t.http().post('/courier/location').set(actor.auth).send(at).expect(204);
    }
    return actor;
  };

  beforeEach(async () => {
    await t.resetDb();
    admin = await t.user('+962790000001', 'admin');
    seller = await t.user('+962790000080');
    await t.prisma.user.update({ where: { id: seller.id }, data: { role: 'seller', sellerStatus: 'approved', businessName: 'متجر النور' } });
    const sellerDoc = await t.prisma.upload.create({ data: { ownerId: seller.id, purpose: 'seller_document', storageKey: `k${seed++}`, mimeType: 'image/png', sizeBytes: 1 } });
    await t.prisma.sellerApplication.create({
      data: { userId: seller.id, businessName: 'متجر النور', contactPhone: '+962790000080', governorate: 'amman', city: 'عمّان', address: 'شارع الجامعة 12', activityType: 'عام', idDocumentId: sellerDoc.id, pickupLat: PICKUP.lat, pickupLng: PICKUP.lng, pickupAddress: 'مقابل البوابة', status: 'approved' },
    });
    buyer = await t.user('+962790000081');
    categoryId = (await t.http().post('/admin/categories').set(admin.auth).send({ slug: 'electronics', nameAr: 'إلكترونيات', nameEn: 'Electronics' }).expect(201)).body.id;
    addressId = (await t.http().post('/addresses').set(buyer.auth).send(HOME).expect(201)).body.id;
  });

  /** An order whose goods the seller has prepared: a delivery task now exists. */
  const readyOrder = async (over: { listing?: object; speed?: string; payOnline?: boolean } = {}) => {
    const imageId = (await t.http().post('/uploads').query({ purpose: 'listing_image' }).set(seller.auth).attach('file', PNG(seed++), 'p.png').expect(201)).body.id;
    const listing = (await t.http().post('/listings').set(seller.auth).send({
      categoryId, market: 'new', title: 'سماعات لاسلكية أصلية', description: 'سماعات بلوتوث جديدة مع كفالة سنة.', price: '100', city: 'عمّان', quantity: 5, imageIds: [imageId], ...over.listing,
    }).expect(201)).body;
    const order = (await t.http().post('/orders').set(buyer.auth).send({ items: [{ listingId: listing.id, quantity: 1 }], addressId, deliverySpeed: over.speed }).expect(201)).body[0];
    await t.http().post(`/orders/${order.id}/pay-deposit`).set(buyer.auth).expect(200);
    if (over.payOnline) await t.http().post(`/orders/${order.id}/pay-remaining`).set(buyer.auth).expect(200);
    await t.http().post(`/orders/${order.id}/seller-confirm`).set(seller.auth).expect(200);
    const task = (await t.http().get('/admin/deliveries').set(admin.auth).expect(200)).body.find((d: { orderId: string }) => d.orderId === order.id);
    return { orderId: order.id as string, taskId: task?.id as string, order };
  };

  const task = (who: Actor, id: string, action: string, body: object = {}) => t.http().post(`/courier/tasks/${id}/${action}`).set(who.auth).send(body);
  const home = async (who: Actor) => (await t.http().get('/courier/home').set(who.auth).expect(200)).body;
  const orderOf = async (id: string) => (await t.http().get(`/orders/${id}`).set(buyer.auth).expect(200)).body;
  const buyerView = async (id: string) => (await t.http().get(`/orders/${id}/delivery`).set(buyer.auth).expect(200)).body;
  const proof = async (who: Actor) => (await t.http().post('/uploads').query({ purpose: 'delivery_proof' }).set(who.auth).attach('file', PNG(seed++), 'proof.png').expect(201)).body.id as string;
  const assign = (taskId: string, courierId: string) => t.http().post(`/admin/deliveries/${taskId}/assign`).set(admin.auth).send({ courierId });

  describe('courier accounts', () => {
    it('are opened by the admin team only, with an ID and a vehicle licence', async () => {
      const input = await courierInput('0790000090', { companyName: 'شركة السهم للتوصيل' });
      await t.http().post('/admin/couriers').set(buyer.auth).send(input).expect(403);
      const created = (await t.http().post('/admin/couriers').set(admin.auth).send(input).expect(201)).body;
      expect(created).toMatchObject({ phone: '+962790000090', name: 'خالد المندوب', companyName: 'شركة السهم للتوصيل', vehicleType: 'دراجة نارية', isActive: true, isAvailable: false, location: null, activeTasks: 0, cashInHand: '0.000' });
      expect((await t.http().get('/admin/couriers').set(admin.auth).expect(200)).body).toHaveLength(1);
      await t.http().get('/admin/couriers').set(buyer.auth).expect(403);
    });

    it.each([
      ['without the vehicle licence', { licenseDocumentId: undefined }],
      ['without the ID', { idDocumentId: undefined }],
      ['with an invalid phone', { phone: '123' }],
      ['without a vehicle', { vehicleType: '' }],
    ])('cannot be opened %s', async (_name, over) => {
      await t.http().post('/admin/couriers').set(admin.auth).send({ ...(await courierInput('+962790000090')), ...over }).expect(400);
      expect(await t.prisma.courierProfile.count()).toBe(0);
    });

    it('need two different documents that the admin uploaded, and a phone with no account yet', async () => {
      const same = await doc();
      expect((await t.http().post('/admin/couriers').set(admin.auth).send(await courierInput('+962790000090', { idDocumentId: same, licenseDocumentId: same }))).body.code).toBe('upload_invalid');
      expect((await t.http().post('/admin/couriers').set(admin.auth).send(await courierInput('+962790000090', { idDocumentId: await doc(buyer) }))).body.code).toBe('upload_invalid');
      // The buyer's phone already has an account.
      expect((await t.http().post('/admin/couriers').set(admin.auth).send(await courierInput('+962790000081'))).body.code).toBe('courier_invalid');
    });

    it('sign in to the courier app only, and nobody else gets into it', async () => {
      const c = await courier('+962790000090');
      expect((await home(c)).courier).toMatchObject({ name: 'خالد المندوب', isAvailable: false });
      await t.http().get('/courier/home').set(buyer.auth).expect(403);
      await t.http().get('/courier/home').set(admin.auth).expect(403);
      await t.http().get('/courier/home').expect(401);
      // A courier is not a buyer.
      await t.http().get('/orders').set(c.auth).expect(200).then((r) => expect(r.body).toEqual([]));
      await t.http().post('/orders').set(c.auth).send({ items: [{ listingId: '00000000-0000-4000-8000-000000000000', quantity: 1 }], addressId }).expect((r) => expect([400, 403, 404]).toContain(r.status));
    });

    it('share their position only while available', async () => {
      const c = await courier('+962790000090');
      expect((await t.http().post('/courier/location').set(c.auth).send(PICKUP)).body.code).toBe('courier_unavailable');
      await t.http().post('/courier/availability').set(c.auth).send({ available: true }).expect(200);
      await t.http().post('/courier/location').set(c.auth).send(PICKUP).expect(204);
      await t.http().post('/courier/location').set(c.auth).send({ lat: 500, lng: 0 }).expect(400);
      expect((await home(c)).courier.location).toMatchObject(PICKUP);
      await t.http().post('/courier/availability').set(c.auth).send({ available: false }).expect(200);
      expect((await t.http().post('/courier/location').set(c.auth).send({ lat: 32, lng: 36 })).status).toBe(409);
    });
  });

  describe('assigning tasks', () => {
    it('opens a task when the seller has the goods ready, waiting for manual assignment by default', async () => {
      const { taskId, orderId } = await readyOrder();
      const tasks = (await t.http().get('/admin/deliveries').query({ status: 'open' }).set(admin.auth).expect(200)).body;
      expect(tasks).toHaveLength(1);
      expect(tasks[0]).toMatchObject({
        id: taskId, orderId, status: 'unassigned', speed: 'next_day', courier: null, itemsSummary: 'سماعات لاسلكية أصلية × 1',
        cashToCollect: '94.000', courierEarning: '3.200', // 80% of the 4.000 fee
        pickup: expect.objectContaining({ name: 'متجر النور', address: 'مقابل البوابة', lat: PICKUP.lat }),
        dropoff: expect.objectContaining({ phone: '+962790000099', lat: HOME.lat }),
      });
      await t.http().get('/admin/deliveries').set(buyer.auth).expect(403);
    });

    it('opens no task for an order the buyer collects from the seller', async () => {
      const { taskId } = await readyOrder({ listing: { deliveryEnabled: false } });
      expect(taskId).toBeUndefined();
      expect(await t.prisma.delivery.count()).toBe(0);
    });

    it('lets the admin team offer a task to a courier, who accepts or declines', async () => {
      const [a, b] = [await courier('+962790000090'), await courier('+962790000091')];
      const { taskId } = await readyOrder();
      await t.http().post(`/admin/deliveries/${taskId}/assign`).set(buyer.auth).send({ courierId: a.id }).expect(403);
      expect((await assign(taskId, buyer.id)).body.code).toBe('courier_invalid');
      expect((await assign(taskId, a.id).expect(200)).body).toMatchObject({ status: 'offered', courier: { id: a.id } });
      expect((await home(a)).tasks).toEqual([expect.objectContaining({ id: taskId, status: 'offered' })]);
      expect((await t.http().get('/notifications').set(a.auth).expect(200)).body.items[0].type).toBe('delivery_offered');

      // Another courier cannot touch it.
      await task(b, taskId, 'accept').expect(404);
      expect((await home(b)).tasks).toEqual([]);

      // Declining hands it back; the admin team offers it to someone else.
      await task(a, taskId, 'reject').expect(204);
      expect((await home(a)).tasks).toEqual([]);
      await assign(taskId, b.id).expect(200);
      expect((await task(b, taskId, 'accept').expect(200)).body.status).toBe('accepted');
      // Once accepted it cannot be handed to someone else or accepted again.
      expect((await assign(taskId, a.id)).body.code).toBe('delivery_state_invalid');
      expect((await task(b, taskId, 'accept')).body.code).toBe('delivery_state_invalid');
      expect((await task(b, taskId, 'reject')).body.code).toBe('delivery_state_invalid');
    });

    it('refuses a disabled courier', async () => {
      const a = await courier('+962790000090');
      await t.http().patch(`/admin/users/${a.id}`).set(admin.auth).send({ isActive: false }).expect(200);
      const { taskId } = await readyOrder();
      expect((await assign(taskId, a.id)).body.code).toBe('courier_invalid');
    });

    it('with auto-assign on, offers the task to the nearest available courier and moves on when declined', async () => {
      await t.http().patch('/admin/settings').set(admin.auth).send({ autoAssign: true }).expect(200);
      const near = await courier('+962790000090', { lat: 31.96, lng: 35.91 });
      const far = await courier('+962790000091', { lat: 32.55, lng: 35.85 });
      const offShift = await courier('+962790000092'); // never went available
      const { taskId } = await readyOrder();

      expect((await home(near)).tasks).toEqual([expect.objectContaining({ id: taskId, status: 'offered' })]);
      expect((await home(far)).tasks).toEqual([]);
      expect((await home(offShift)).tasks).toEqual([]);

      await task(near, taskId, 'reject').expect(204);
      expect((await home(far)).tasks).toEqual([expect.objectContaining({ id: taskId, status: 'offered' })]);
      // Declined by everyone available: it waits for the admin team, and is not re-offered to those who declined.
      await task(far, taskId, 'reject').expect(204);
      const waiting = (await t.http().get('/admin/deliveries').set(admin.auth)).body[0];
      expect(waiting).toMatchObject({ status: 'unassigned', courier: null });
      expect((await home(near)).tasks).toEqual([]);
      // Manual assignment still works with auto-assign on.
      await assign(taskId, offShift.id).expect(200);
    });

    it('with auto-assign on but nobody available, leaves the task for manual assignment', async () => {
      await t.http().patch('/admin/settings').set(admin.auth).send({ autoAssign: true }).expect(200);
      await courier('+962790000090');
      const { taskId } = await readyOrder();
      expect((await t.http().get('/admin/deliveries').set(admin.auth)).body[0]).toMatchObject({ id: taskId, status: 'unassigned' });
    });
  });

  describe('carrying out a delivery', () => {
    const accepted = async (over: Parameters<typeof readyOrder>[0] = {}) => {
      const c = await courier('+962790000090', { lat: 31.96, lng: 35.91 });
      const ready = await readyOrder(over);
      await assign(ready.taskId, c.id).expect(200);
      await task(c, ready.taskId, 'accept').expect(200);
      return { c, ...ready };
    };

    it('moves the order step by step and tells the buyer', async () => {
      const { c, taskId, orderId } = await accepted();
      // Steps cannot be skipped.
      expect((await task(c, taskId, 'out-for-delivery')).body.code).toBe('delivery_state_invalid');
      expect((await task(c, taskId, 'picked-up').expect(200)).body.status).toBe('picked_up');
      expect((await orderOf(orderId)).status).toBe('picked_up');
      expect((await task(c, taskId, 'picked-up')).body.code).toBe('delivery_state_invalid');
      await task(c, taskId, 'out-for-delivery').expect(200);
      expect((await orderOf(orderId)).status).toBe('out_for_delivery');
      const notes = (await t.http().get('/notifications').set(buyer.auth).expect(200)).body.items;
      expect(notes[0]).toMatchObject({ type: 'order_update', data: { status: 'out_for_delivery' } });
    });

    it('needs both proofs to deliver: the buyer code and a photo', async () => {
      const { c, taskId, orderId } = await accepted();
      await task(c, taskId, 'picked-up').expect(200);
      const photo = await proof(c);
      const { confirmCode } = await buyerView(orderId);
      expect(confirmCode).toMatch(/^\d{4}$/);

      // Not on the way yet.
      expect((await task(c, taskId, 'deliver', { code: confirmCode, proofUploadId: photo })).body.code).toBe('delivery_state_invalid');
      await task(c, taskId, 'out-for-delivery').expect(200);

      const wrong = confirmCode === '0000' ? '1111' : '0000';
      expect((await task(c, taskId, 'deliver', { code: wrong, proofUploadId: photo })).body.code).toBe('delivery_code_invalid');
      await task(c, taskId, 'deliver', { code: confirmCode }).expect(400);
      await task(c, taskId, 'deliver', { proofUploadId: photo }).expect(400);
      // The photo must be the courier's own delivery photo, not just any file.
      expect((await task(c, taskId, 'deliver', { code: confirmCode, proofUploadId: await doc() })).body.code).toBe('upload_invalid');
      expect((await orderOf(orderId)).status).toBe('out_for_delivery');

      const done = await task(c, taskId, 'deliver', { code: confirmCode, proofUploadId: photo }).expect(200);
      expect(done.body).toMatchObject({ status: 'delivered', cashToCollect: '94.000' });
      expect(await orderOf(orderId)).toMatchObject({ status: 'delivered', remainingPaidVia: 'cod', fundsStatus: 'held' });
      expect((await task(c, taskId, 'deliver', { code: confirmCode, proofUploadId: photo })).body.code).toBe('delivery_state_invalid');

      // The photo stays private: the courier and admins only.
      await t.http().get(`/uploads/${photo}`).set(admin.auth).expect(200);
      await t.http().get(`/uploads/${photo}`).set(buyer.auth).expect(404);
      await t.http().get(`/media/${photo}`).expect(404);
    });

    it('collects nothing at the door when the buyer already paid online', async () => {
      const { c, taskId, orderId } = await accepted({ payOnline: true });
      expect((await home(c)).tasks[0].cashToCollect).toBe('0.000');
      await task(c, taskId, 'picked-up');
      await task(c, taskId, 'out-for-delivery');
      const { confirmCode } = await buyerView(orderId);
      const done = await task(c, taskId, 'deliver', { code: confirmCode, proofUploadId: await proof(c) }).expect(200);
      expect(done.body.cashToCollect).toBe('0.000');
      expect((await home(c)).summary.cashInHand).toBe('0.000');
      expect((await orderOf(orderId)).remainingPaidVia).toBe('online');
    });

    it('tracks the cash the courier holds and their earnings, until the admin team settles', async () => {
      const { c, taskId, orderId } = await accepted();
      await task(c, taskId, 'picked-up');
      await task(c, taskId, 'out-for-delivery');
      await task(c, taskId, 'deliver', { code: (await buyerView(orderId)).confirmCode, proofUploadId: await proof(c) }).expect(200);

      expect((await home(c)).summary).toEqual({ deliveredToday: 1, earningsToday: '3.200', cashInHand: '94.000' });
      expect((await t.http().get('/admin/couriers').set(admin.auth)).body[0]).toMatchObject({ cashInHand: '94.000', activeTasks: 0 });

      await t.http().post(`/admin/couriers/${c.id}/settle`).set(c.auth).expect(403);
      expect((await t.http().post(`/admin/couriers/${c.id}/settle`).set(admin.auth).expect(200)).body.cashInHand).toBe('0.000');
      // Earnings for the day stay; only the cash is cleared.
      expect((await home(c)).summary).toEqual({ deliveredToday: 1, earningsToday: '3.200', cashInHand: '0.000' });
      await t.http().post(`/admin/couriers/${buyer.id}/settle`).set(admin.auth).expect(404);
    });

    it('shows the buyer the courier and the code, and the live position only while on the way', async () => {
      const c = await courier('+962790000090', { lat: 31.96, lng: 35.91 });
      const { taskId, orderId } = await readyOrder();
      expect(await buyerView(orderId)).toMatchObject({ status: 'unassigned', courier: null, location: null });
      await assign(taskId, c.id);
      // Offered but not accepted: still no courier details.
      expect((await buyerView(orderId)).courier).toBeNull();
      await task(c, taskId, 'accept');
      expect(await buyerView(orderId)).toMatchObject({ status: 'accepted', courier: { name: 'خالد المندوب', phone: '+962790000090', vehiclePlate: '12-34567' }, location: null });
      await task(c, taskId, 'picked-up');
      expect((await buyerView(orderId)).location).toBeNull();
      await task(c, taskId, 'out-for-delivery');
      await t.http().post('/courier/location').set(c.auth).send({ lat: 32.0, lng: 35.9 }).expect(204);
      expect((await buyerView(orderId)).location).toMatchObject({ lat: 32.0, lng: 35.9 });

      // Only the buyer of this order gets any of it; the code never reaches the seller or the courier.
      expect((await t.http().get(`/orders/${orderId}/delivery`).set(seller.auth).expect(200)).body).toEqual({});
      expect((await t.http().get(`/orders/${orderId}/delivery`).set(c.auth).expect(200)).body).toEqual({});
      expect(JSON.stringify(await home(c))).not.toContain((await buyerView(orderId)).confirmCode);
    });

    it('drops the task when the order is cancelled', async () => {
      const { c, taskId, orderId } = await accepted();
      await t.http().post(`/orders/${orderId}/cancel`).set(seller.auth).send({ reason: 'القطعة تالفة' }).expect(200);
      expect((await home(c)).tasks).toEqual([]);
      expect((await task(c, taskId, 'picked-up')).body.code).toBe('delivery_state_invalid');
      expect((await t.http().get('/admin/deliveries').query({ status: 'cancelled' }).set(admin.auth)).body).toHaveLength(1);
    });

    it('keeps the task in step when the admin team records the steps instead', async () => {
      const { c, taskId, orderId } = await accepted();
      for (const status of ['picked_up', 'out_for_delivery', 'delivered']) {
        await t.http().post(`/admin/orders/${orderId}/advance`).set(admin.auth).send({ status }).expect(200);
      }
      const row = (await t.http().get('/admin/deliveries').set(admin.auth)).body.find((d: { id: string }) => d.id === taskId);
      expect(row).toMatchObject({ status: 'delivered', cashToCollect: '94.000' });
      expect((await home(c)).summary.cashInHand).toBe('94.000');
    });
  });

  describe('same-day delivery', () => {
    const quote = async (address = addressId, speed = 'same_day') => {
      const imageId = (await t.http().post('/uploads').query({ purpose: 'listing_image' }).set(seller.auth).attach('file', PNG(seed++), 'p.png').expect(201)).body.id;
      const listing = (await t.http().post('/listings').set(seller.auth).send({ categoryId, market: 'new', title: 'شاحن سريع أصلي', description: 'شاحن سريع أصلي مع كفالة سنة.', price: '100', city: 'عمّان', imageIds: [imageId] }).expect(201)).body;
      return (await t.http().post('/checkout/quote').set(buyer.auth).send({ items: [{ listingId: listing.id, quantity: 1 }], addressId: address, deliverySpeed: speed }).expect(200)).body.orders[0];
    };

    it('adds the same-day extra to the delivery fee and shows the speed to the courier', async () => {
      const { order, taskId } = await readyOrder({ speed: 'same_day' });
      // 4.000 by distance + 1.000 same-day extra
      expect(order).toMatchObject({ deliverySpeed: 'same_day', deliveryFee: '5.000', remainingAmount: '95.000' });
      const row = (await t.http().get('/admin/deliveries').set(admin.auth)).body.find((d: { id: string }) => d.id === taskId);
      // The platform keeps a fixed 0.500 of a same-day fee; the courier gets the rest.
      expect(row).toMatchObject({ speed: 'same_day', courierEarning: '4.500' });
      const next = await readyOrder();
      expect(next.order).toMatchObject({ deliverySpeed: 'next_day', deliveryFee: '4.000' });
      await t.http().post('/orders').set(buyer.auth).send({ items: [{ listingId: '00000000-0000-4000-8000-000000000000', quantity: 1 }], addressId, deliverySpeed: 'now' }).expect(400);
    });

    it('is offered only when seller and buyer are in the same governorate', async () => {
      expect(await quote()).toMatchObject({ sameDayAvailable: true, deliverySpeed: 'same_day' });
      const irbid = (await t.http().post('/addresses').set(buyer.auth).send({ ...HOME, label: 'إربد', governorate: 'irbid', city: 'إربد', lat: 32.5556, lng: 35.85 }).expect(201)).body.id;
      // Asked for same-day, but it crosses governorates: the order goes next-day at the next-day price.
      const far = await quote(irbid);
      expect(far).toMatchObject({ sameDayAvailable: false, deliverySpeed: 'next_day' });
      const nextDay = await quote(irbid, 'next_day');
      expect(far.deliveryFee).toBe(nextDay.deliveryFee);
    });

    it('can be switched off by the admin team, and on again', async () => {
      await t.http().patch('/admin/settings').set(buyer.auth).send({ sameDayEnabled: false }).expect(403);
      await t.http().patch('/admin/settings').set(admin.auth).send({ sameDayEnabled: false }).expect(200);
      expect((await t.http().get('/settings').expect(200)).body.sameDayEnabled).toBe(false);
      expect(await quote()).toMatchObject({ sameDayAvailable: false, deliverySpeed: 'next_day', deliveryFee: '4.000' });
      const { order } = await readyOrder({ speed: 'same_day' });
      expect(order).toMatchObject({ deliverySpeed: 'next_day', deliveryFee: '4.000' });

      await t.http().patch('/admin/settings').set(admin.auth).send({ sameDayEnabled: true }).expect(200);
      expect((await quote()).sameDayAvailable).toBe(true);
    });

    it('is not offered when the seller has no governorate on record', async () => {
      await t.prisma.sellerApplication.updateMany({ data: { governorate: null } });
      expect(await quote()).toMatchObject({ sameDayAvailable: false, deliverySpeed: 'next_day' });
    });

    it('goes out to every courier on shift, and the first to accept takes it', async () => {
      const [a, b] = [await courier('+962790000090', { lat: 31.96, lng: 35.91 }), await courier('+962790000091', { lat: 32.5, lng: 35.8 })];
      const offShift = await courier('+962790000092');
      const { taskId, orderId } = await readyOrder({ speed: 'same_day' });

      // Both couriers on shift see it as a new task, wherever they are; the one off shift does not.
      for (const c of [a, b]) {
        expect((await home(c)).tasks).toEqual([expect.objectContaining({ id: taskId, status: 'offered', speed: 'same_day' })]);
        expect((await t.http().get('/notifications').set(c.auth).expect(200)).body.items[0]).toMatchObject({ type: 'delivery_offered', data: { orderId } });
      }
      expect((await home(offShift)).tasks).toEqual([]);
      await task(offShift, taskId, 'accept').expect(404);
      expect((await t.http().get('/admin/deliveries').set(admin.auth)).body[0]).toMatchObject({ status: 'unassigned', courier: null });

      const results = await Promise.all([task(a, taskId, 'accept'), task(b, taskId, 'accept')]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      const winner = results[0].status === 200 ? a : b;
      const loser = winner === a ? b : a;
      expect((await home(winner)).tasks[0]).toMatchObject({ id: taskId, status: 'accepted' });
      expect(results.find((r) => r.status === 409)!.body.code).toBe('delivery_taken');
      expect((await home(loser)).tasks).toEqual([]);
      // A late tap gets the same clear answer.
      expect((await task(loser, taskId, 'accept')).body.code).toBe('delivery_taken');
      // From here it is a normal task for the winner.
      await task(loser, taskId, 'picked-up').expect(404);
      await task(winner, taskId, 'picked-up').expect(200);
    });

    it('lets a courier pass on a same-day task without taking it from the others', async () => {
      const [a, b] = [await courier('+962790000090', { lat: 31.96, lng: 35.91 }), await courier('+962790000091', { lat: 31.97, lng: 35.91 })];
      const { taskId } = await readyOrder({ speed: 'same_day' });
      await task(a, taskId, 'reject').expect(204);
      expect((await home(a)).tasks).toEqual([]);
      await task(a, taskId, 'accept').expect(404);
      expect((await home(b)).tasks).toHaveLength(1);
      await task(b, taskId, 'accept').expect(200);
    });

    it('can still be assigned by the admin team', async () => {
      const a = await courier('+962790000090');
      const { taskId } = await readyOrder({ speed: 'same_day' });
      expect((await assign(taskId, a.id).expect(200)).body).toMatchObject({ status: 'offered', courier: { id: a.id } });
      await task(a, taskId, 'accept').expect(200);
    });

    it('uses the platform fee, courier share and same-day extra the admin team set', async () => {
      await t.http().patch('/admin/settings').set(admin.auth).send({ courierSharePercent: 50, sameDayExtraFee: 2, sameDayPlatformFee: 1.5 }).expect(200);
      const sameDay = await readyOrder({ speed: 'same_day' });
      expect(sameDay.order.deliveryFee).toBe('6.000');
      const rows = async () => (await t.http().get('/admin/deliveries').set(admin.auth)).body;
      // Same-day: fee minus the platform's fixed 1.500.
      expect((await rows()).find((d: { id: string }) => d.id === sameDay.taskId).courierEarning).toBe('4.500');
      // Next-day: half of the 4.000 fee.
      const nextDay = await readyOrder();
      expect((await rows()).find((d: { id: string }) => d.id === nextDay.taskId).courierEarning).toBe('2.000');

      // A platform fee larger than the delivery fee leaves the courier nothing, never a negative amount.
      await t.http().patch('/admin/settings').set(admin.auth).send({ sameDayPlatformFee: 50 }).expect(200);
      const big = await readyOrder({ speed: 'same_day' });
      expect((await rows()).find((d: { id: string }) => d.id === big.taskId).courierEarning).toBe('0.000');
      for (const bad of [{ courierSharePercent: 120 }, { sameDayExtraFee: -1 }, { sameDayPlatformFee: -1 }, { autoAssign: 'yes' }, { sameDayEnabled: 'no' }]) {
        expect((await t.http().patch('/admin/settings').set(admin.auth).send(bad)).status).toBe(400);
      }
    });
  });
});
