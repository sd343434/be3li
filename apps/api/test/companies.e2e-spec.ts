import { createTestApp, type TestApp } from './helpers';

const PNG = (seed: number) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, seed)]);
type Actor = Awaited<ReturnType<TestApp['user']>>;
const PICKUP = { lat: 31.9539, lng: 35.9106 };
const HOME = { label: 'البيت', governorate: 'amman', city: 'عمّان', details: 'شارع المدينة المنورة، بناية 5', phone: '0790000099', lat: 32.0439, lng: 35.9106 };

describe('Delivery companies', () => {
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
    seller = await t.user('+962790000170');
    await t.prisma.user.update({ where: { id: seller.id }, data: { role: 'seller', sellerStatus: 'approved', businessName: 'متجر النور' } });
    const sellerDoc = await t.prisma.upload.create({ data: { ownerId: seller.id, purpose: 'seller_document', storageKey: `k${seed++}`, mimeType: 'image/png', sizeBytes: 1 } });
    await t.prisma.sellerApplication.create({ data: { userId: seller.id, businessName: 'متجر النور', contactPhone: '+962790000170', governorate: 'amman', city: 'عمّان', address: 'شارع الجامعة 12', activityType: 'عام', idDocumentId: sellerDoc.id, pickupLat: PICKUP.lat, pickupLng: PICKUP.lng, pickupAddress: 'مقابل البوابة', status: 'approved' } });
    buyer = await t.user('+962790000171');
    categoryId = (await t.http().post('/admin/categories').set(admin.auth).send({ slug: 'electronics', nameAr: 'إلكترونيات', nameEn: 'Electronics' }).expect(201)).body.id;
    addressId = (await t.http().post('/addresses').set(buyer.auth).send(HOME).expect(201)).body.id;
  });

  const doc = async (who: Actor) => (await t.http().post('/uploads').set(who.auth).attach('file', PNG(seed++), 'd.png').expect(201)).body.id as string;
  const createCompany = (over: object = {}) =>
    t.http().post('/admin/delivery-companies').set(admin.auth).send({ name: 'السريع للتوصيل', contactPhone: '+962790000180', dispatcherPhone: '+962790000181', mode: 'app', ...over });
  /** A company on our app, with its dispatcher signed in to the panel. */
  const appCompany = async (over: object = {}) => {
    const company = (await createCompany(over).expect(201)).body;
    const dispatcher = await t.user('+962790000181', 'admin');
    return { company, dispatcher };
  };
  /** A driver the dispatcher added and the admin team switched on, signed in to the courier app. */
  const driver = async (dispatcher: Actor, phone: string, driverKind?: 'pickup' | 'delivery' | 'both') => {
    const created = (await t.http().post('/company/couriers').set(dispatcher.auth).send({ phone, name: 'سائق الشركة', vehicleType: 'فان', vehiclePlate: '20-11111', driverKind, idDocumentId: await doc(dispatcher), licenseDocumentId: await doc(dispatcher) }).expect(201)).body;
    await t.http().patch(`/admin/users/${created.id}`).set(admin.auth).send({ isActive: true }).expect(200);
    return { id: created.id as string, actor: await t.user(phone, 'courier') };
  };
  const readyOrder = async () => {
    const imageId = (await t.http().post('/uploads').query({ purpose: 'listing_image' }).set(seller.auth).attach('file', PNG(seed++), 'p.png').expect(201)).body.id;
    const listing = (await t.http().post('/listings').set(seller.auth).send({ categoryId, market: 'new', title: 'سماعات لاسلكية أصلية', description: 'سماعات بلوتوث جديدة مع كفالة سنة.', price: '100', city: 'عمّان', quantity: 5, imageIds: [imageId] }).expect(201)).body;
    const order = (await t.http().post('/orders').set(buyer.auth).send({ items: [{ listingId: listing.id, quantity: 1 }], addressId }).expect(201)).body[0];
    await t.http().post(`/orders/${order.id}/pay-deposit`).set(buyer.auth).expect(200);
    await t.http().post(`/orders/${order.id}/seller-confirm`).set(seller.auth).expect(200);
    const task = (await t.http().get('/admin/deliveries').set(admin.auth).expect(200)).body.find((d: { orderId: string }) => d.orderId === order.id);
    return { orderId: order.id as string, taskId: task.id as string };
  };
  const toCompany = (taskId: string, companyId: string) => t.http().post(`/admin/deliveries/${taskId}/assign-company`).set(admin.auth).send({ companyId });
  const orderStatus = async (id: string) => (await t.http().get(`/orders/${id}`).set(buyer.auth).expect(200)).body.status;
  const code = async (orderId: string) => (await t.http().get(`/orders/${orderId}/delivery`).set(buyer.auth).expect(200)).body.confirmCode as string;
  const proof = async (who: Actor) => (await t.http().post('/uploads').query({ purpose: 'delivery_proof' }).set(who.auth).attach('file', PNG(seed++), 'proof.png').expect(201)).body.id as string;

  describe('opening a company', () => {
    it('is done by admins, and opens the dispatcher\'s account with it', async () => {
      await t.http().post('/admin/delivery-companies').set(buyer.auth).send({ name: 'x' }).expect(403);
      const res = await createCompany({ governorates: ['amman', 'zarqa'] });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ name: 'السريع للتوصيل', mode: 'app', governorates: ['amman', 'zarqa'], hasApiKey: false, dispatcherPhone: '+962790000181', drivers: 0 });
      expect(res.body.apiKey).toBeUndefined();
      // The dispatcher signs in to the panel, and to nothing else.
      const dispatcher = await t.user('+962790000181', 'admin');
      expect((await t.http().get('/company').set(dispatcher.auth).expect(200)).body.name).toBe('السريع للتوصيل');
      // (A fresh code each time: the tests do not wait out the resend delay.)
      await t.prisma.otpCode.deleteMany();
      expect((await t.signIn('+962790000181', 'mobile')).body.code).toBe('wrong_app');
      await t.prisma.otpCode.deleteMany();
      expect((await t.signIn('+962790000181', 'courier')).body.code).toBe('wrong_app');
      await t.http().get('/admin/users').set(dispatcher.auth).expect(403);
      await t.http().get('/admin/delivery-companies').set(dispatcher.auth).expect(403);
    });

    it('can be edited later: name, phone, governorates and what it takes automatically — but not how it works', async () => {
      const company = (await createCompany({ governorates: ['amman'] }).expect(201)).body;
      const res = await t.http().patch(`/admin/delivery-companies/${company.id}`).set(admin.auth).send({ name: 'السريع إكسبرس', contactPhone: '0790000188', governorates: ['amman', 'irbid'], autoAssign: true, autoSameDay: true, mode: 'api' });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ name: 'السريع إكسبرس', contactPhone: '+962790000188', governorates: ['amman', 'irbid'], autoAssign: true, autoSameDay: true, mode: 'app' });
      // Taking orders automatically needs governorates to take them from.
      expect((await t.http().patch(`/admin/delivery-companies/${company.id}`).set(admin.auth).send({ governorates: [] }).expect(200)).body).toMatchObject({ autoAssign: false, autoSameDay: false });
      expect((await t.http().patch(`/admin/delivery-companies/${company.id}`).set(admin.auth).send({ contactPhone: 'nope' })).body.code).toBe('phone_invalid');
      await t.http().patch(`/admin/delivery-companies/${company.id}`).set(buyer.auth).send({ name: 'اختراق' }).expect(403);
    });

    it('can have several dispatchers; a number is changed by adding the new one and removing the old', async () => {
      const company = (await createCompany().expect(201)).body;
      const first = await t.user('+962790000181', 'admin');
      const base = `/admin/delivery-companies/${company.id}/dispatchers`;
      // The only dispatcher cannot be removed.
      expect((await t.http().delete(`${base}/${company.dispatchers[0].id}`).set(admin.auth)).body.code).toBe('company_invalid');

      const added = (await t.http().post(base).set(admin.auth).send({ phone: '0790000189', name: 'ليلى' }).expect(200)).body;
      expect(added.dispatchers.map((d: { phone: string }) => d.phone)).toEqual(['+962790000181', '+962790000189']);
      const second = await t.user('+962790000189', 'admin');
      expect((await t.http().get('/company').set(second.auth).expect(200)).body.name).toBe('السريع للتوصيل');

      // Removing the first: their session stops working at once, and they cannot sign in again.
      await t.http().delete(`${base}/${company.dispatchers[0].id}`).set(admin.auth).expect(200);
      await t.http().get('/company').set(first.auth).expect(401);
      await t.prisma.otpCode.deleteMany();
      expect((await t.signIn('+962790000181', 'admin')).body.code).toBe('account_disabled');
      expect((await t.http().get('/company').set(second.auth).expect(200)).body.dispatchers).toHaveLength(1);

      // A number that belongs to a buyer cannot become a dispatcher; a removed dispatcher can come back.
      expect((await t.http().post(base).set(admin.auth).send({ phone: '+962790000171' })).body.code).toBe('company_invalid');
      await t.http().post(base).set(admin.auth).send({ phone: '+962790000181' }).expect(200);
      await t.prisma.otpCode.deleteMany();
      expect((await t.signIn('+962790000181', 'admin')).status).toBe(200);
      await t.http().post(base).set(buyer.auth).send({ phone: '+962790000191' }).expect(403);
    });

    it('refuses bad details and a dispatcher phone that already has an account', async () => {
      expect((await createCompany({ name: 'x' })).status).toBe(400);
      expect((await createCompany({ governorates: ['atlantis'] })).body.code).toBe('company_invalid');
      expect((await createCompany({ mode: 'api', webhookUrl: 'http://insecure.example/hook' })).body.code).toBe('company_invalid');
      expect((await createCompany({ dispatcherPhone: '+962790000171' })).body.code).toBe('company_invalid'); // the buyer's number
      expect(await t.prisma.deliveryCompany.count()).toBe(0);
    });
  });

  describe('a company on the be3li courier app', () => {
    it('lets the dispatcher add drivers, who work only once the admin team switches them on', async () => {
      const { dispatcher } = await appCompany();
      const created = (await t.http().post('/company/couriers').set(dispatcher.auth).send({ phone: '+962790000190', name: 'سائق الشركة', vehicleType: 'فان', vehiclePlate: '20-11111', idDocumentId: await doc(dispatcher), licenseDocumentId: await doc(dispatcher) }).expect(201)).body;
      expect(created).toMatchObject({ isActive: false, companyName: 'السريع للتوصيل' });
      expect((await t.signIn('+962790000190', 'courier')).body.code).toBe('account_disabled');
      await t.http().patch(`/admin/users/${created.id}`).set(admin.auth).send({ isActive: true }).expect(200);
      await t.prisma.otpCode.deleteMany();
      expect((await t.signIn('+962790000190', 'courier')).status).toBe(200);
      expect((await t.http().get('/company/couriers').set(dispatcher.auth).expect(200)).body).toHaveLength(1);
    });

    it('carries a task in two legs: a pickup driver to the warehouse, then a delivery driver to the buyer', async () => {
      const { company, dispatcher } = await appCompany();
      await t.http().post('/company/warehouse').set(dispatcher.auth).send({ warehouseAddress: 'ماركا، شارع الصناعة 4' }).expect(200);
      const fetcher = await driver(dispatcher, '+962790000191', 'pickup');
      const d = await driver(dispatcher, '+962790000190', 'delivery');
      const { orderId, taskId } = await readyOrder();

      const handed = await toCompany(taskId, company.id);
      expect(handed.status).toBe(200);
      expect(handed.body).toMatchObject({ status: 'unassigned', stage: 'pickup', company: { name: 'السريع للتوصيل' }, courier: null });
      expect((await t.http().get('/company/deliveries').set(dispatcher.auth).expect(200)).body).toHaveLength(1);
      const assign = (courierId: string) => t.http().post(`/company/deliveries/${taskId}/assign`).set(dispatcher.auth).send({ courierId });
      const as = (who: Actor) => (action: string, body: object = {}) => t.http().post(`/courier/tasks/${taskId}/${action}`).set(who.auth).send(body);
      const home = async (who: Actor) => (await t.http().get('/courier/home').set(who.auth).expect(200)).body.tasks;

      // Leg one needs a pickup driver.
      expect((await assign(d.id)).body.code).toBe('driver_kind_mismatch');
      // The warehouse cannot receive what nobody collected yet.
      expect((await t.http().post(`/company/deliveries/${taskId}/receive`).set(dispatcher.auth)).body.code).toBe('delivery_state_invalid');
      await assign(fetcher.id).expect(200);
      // The pickup driver's trip ends at the warehouse, and involves no cash.
      const first = (await home(fetcher.actor))[0];
      expect(first).toMatchObject({ stage: 'pickup', cashToCollect: '0.000', dropoff: { name: 'السريع للتوصيل', address: 'ماركا، شارع الصناعة 4' } });
      expect(first.pickup.name).toBe('متجر النور');
      await as(fetcher.actor)('accept').expect(200);
      await as(fetcher.actor)('picked-up').expect(200);
      expect(await orderStatus(orderId)).toBe('picked_up');
      // The buyer's tracking knows a warehouse stop is coming, and when it happened.
      const tracking = async () => (await t.http().get(`/orders/${orderId}`).set(buyer.auth).expect(200)).body.warehouse;
      expect(await tracking()).toEqual({ at: null });
      // …they do not go on to the buyer.
      expect((await as(fetcher.actor)('out-for-delivery')).body.code).toBe('delivery_state_invalid');
      // A delivery driver cannot be assigned before the goods are in.
      expect((await assign(d.id)).body.code).toBe('driver_kind_mismatch');

      // The dispatcher confirms the goods arrived: the pickup driver is done, the buyer is told.
      await t.http().post(`/company/deliveries/${taskId}/receive`).set(buyer.auth).expect(403);
      const received = (await t.http().post(`/company/deliveries/${taskId}/receive`).set(dispatcher.auth).expect(200)).body;
      expect(received).toMatchObject({ status: 'at_warehouse', stage: 'delivery', courier: null });
      expect((await tracking()).at).toEqual(expect.any(String));
      expect(await home(fetcher.actor)).toHaveLength(0);
      expect((await t.http().get(`/orders/${orderId}/delivery`).set(buyer.auth).expect(200)).body).toMatchObject({ status: 'at_warehouse', courier: null });
      expect(await t.prisma.notification.count({ where: { userId: buyer.id, type: 'order_at_warehouse' } })).toBe(1);
      expect((await t.http().get('/company').set(dispatcher.auth).expect(200)).body.openTasks).toBe(1);

      // Leg two needs a delivery driver; one who declines leaves the goods at the warehouse.
      expect((await assign(fetcher.id)).body.code).toBe('driver_kind_mismatch');
      await assign(d.id).expect(200);
      expect((await home(d.actor))[0]).toMatchObject({ stage: 'delivery', status: 'offered', pickup: { name: 'السريع للتوصيل', address: 'ماركا، شارع الصناعة 4' } });
      await as(d.actor)('reject').expect(204);
      expect((await t.prisma.delivery.findUniqueOrThrow({ where: { id: taskId } })).status).toBe('at_warehouse');
      await assign(d.id).expect(200);
      const act = as(d.actor);
      await act('accept').expect(200);
      // Collecting from the warehouse puts the order on its way.
      expect((await act('picked-up').expect(200)).body.status).toBe('out_for_delivery');
      expect(await orderStatus(orderId)).toBe('out_for_delivery');
      await act('deliver', { code: await code(orderId), proofUploadId: await proof(d.actor) }).expect(200);
      expect(await orderStatus(orderId)).toBe('delivered');
      expect(await t.prisma.delivery.findUniqueOrThrow({ where: { id: taskId } })).toMatchObject({ pickupCourierId: fetcher.id, courierId: d.id });

      // The company's account: one delivery, its fee owed, the cash its driver holds.
      const mine = (await t.http().get('/company').set(dispatcher.auth).expect(200)).body;
      expect(mine).toMatchObject({ delivered: 1, openTasks: 0, drivers: 2 });
      expect(Number(mine.earningsDue)).toBeGreaterThan(0);
      expect(mine.cashInHand).toBe((await t.prisma.delivery.findUniqueOrThrow({ where: { id: taskId } })).cashCollected.toFixed(3));
      // …and per driver, as before.
      const people = (await t.http().get('/company/couriers').set(dispatcher.auth).expect(200)).body;
      expect(people.find((c: { id: string }) => c.id === d.id)).toMatchObject({ cashInHand: mine.cashInHand, driverKind: 'delivery' });
      expect(people.find((c: { id: string }) => c.id === fetcher.id)).toMatchObject({ cashInHand: '0.000', driverKind: 'pickup' });
      // The admin team settles with the company as a whole.
      const settled = (await t.http().post(`/admin/delivery-companies/${company.id}/settle`).set(admin.auth).expect(200)).body;
      expect(settled).toMatchObject({ earningsDue: '0.000', cashInHand: '0.000', delivered: 1 });
    });

    it('lets one driver who does both carry both legs, and the dispatcher change what a driver does', async () => {
      const { company, dispatcher } = await appCompany();
      const d = await driver(dispatcher, '+962790000190'); // both, by default
      const { orderId, taskId } = await readyOrder();
      await toCompany(taskId, company.id).expect(200);
      const assign = () => t.http().post(`/company/deliveries/${taskId}/assign`).set(dispatcher.auth).send({ courierId: d.id });
      const act = (action: string, body: object = {}) => t.http().post(`/courier/tasks/${taskId}/${action}`).set(d.actor.auth).send(body);
      await assign().expect(200);
      await act('accept').expect(200);
      await act('picked-up').expect(200);
      await t.http().post(`/company/deliveries/${taskId}/receive`).set(dispatcher.auth).expect(200);

      // Now only a pickup driver: no longer right for the second leg, until changed back.
      expect((await t.http().post(`/company/couriers/${d.id}/kind`).set(dispatcher.auth).send({ driverKind: 'pickup' }).expect(200)).body.driverKind).toBe('pickup');
      expect((await assign()).body.code).toBe('driver_kind_mismatch');
      await t.http().post(`/company/couriers/${d.id}/kind`).set(dispatcher.auth).send({ driverKind: 'nope' }).expect(400);
      await t.http().post(`/company/couriers/${d.id}/kind`).set(buyer.auth).send({ driverKind: 'both' }).expect(403);
      await t.http().post(`/company/couriers/${d.id}/kind`).set(dispatcher.auth).send({ driverKind: 'both' }).expect(200);
      await assign().expect(200);
      await act('accept').expect(200);
      await act('picked-up').expect(200);
      await act('deliver', { code: await code(orderId), proofUploadId: await proof(d.actor) }).expect(200);
      expect(await orderStatus(orderId)).toBe('delivered');
    });

    it('keeps each company to its own tasks and its own drivers', async () => {
      const { company, dispatcher } = await appCompany();
      const d = await driver(dispatcher, '+962790000190');
      const otherCompany = (await createCompany({ name: 'البرق', contactPhone: '+962790000182', dispatcherPhone: '+962790000183' }).expect(201)).body;
      const otherDispatcher = await t.user('+962790000183', 'admin');
      const { taskId } = await readyOrder();
      await toCompany(taskId, company.id).expect(200);

      expect((await t.http().get('/company/deliveries').set(otherDispatcher.auth).expect(200)).body).toHaveLength(0);
      await t.http().post(`/company/deliveries/${taskId}/assign`).set(otherDispatcher.auth).send({ courierId: d.id }).expect(404);
      // An independent courier is not one of the company's drivers.
      await t.http().post('/admin/couriers').set(admin.auth).send({ phone: '+962790000195', name: 'مستقل', vehicleType: 'دراجة', vehiclePlate: '1-1', idDocumentId: await doc(admin), licenseDocumentId: await doc(admin) }).expect(201);
      const independent = (await t.http().get('/admin/couriers').set(admin.auth).expect(200)).body.find((c: { phone: string }) => c.phone === '+962790000195');
      expect((await t.http().post(`/company/deliveries/${taskId}/assign`).set(dispatcher.auth).send({ courierId: independent.id })).body.code).toBe('courier_invalid');
      expect(otherCompany.id).not.toBe(company.id);
      // A buyer or a courier has no business in the company pages.
      await t.http().get('/company').set(buyer.auth).expect(403);
      await t.http().get('/company/deliveries').set(d.actor.auth).expect(403);
    });

    it('takes the orders of its governorates by itself when set to', async () => {
      const { company, dispatcher } = await appCompany({ governorates: ['amman'], autoAssign: true });
      const { taskId } = await readyOrder(); // the seller is in Amman
      const mine = (await t.http().get('/company/deliveries').set(dispatcher.auth).expect(200)).body;
      expect(mine.map((d: { id: string }) => d.id)).toEqual([taskId]);
      // A company covering another governorate gets nothing.
      await t.http().patch(`/admin/delivery-companies/${company.id}`).set(admin.auth).send({ governorates: ['irbid'], autoAssign: true }).expect(200);
      await readyOrder();
      expect((await t.http().get('/company/deliveries').set(dispatcher.auth).expect(200)).body).toHaveLength(1);
    });

    it('can be the company for same-day orders, which then skip the open offer to every courier', async () => {
      const sameDayOrder = async () => {
        const imageId = (await t.http().post('/uploads').query({ purpose: 'listing_image' }).set(seller.auth).attach('file', PNG(seed++), 'p.png').expect(201)).body.id;
        const listing = (await t.http().post('/listings').set(seller.auth).send({ categoryId, market: 'new', title: 'سماعات لاسلكية أصلية', description: 'سماعات بلوتوث جديدة مع كفالة سنة.', price: '100', city: 'عمّان', quantity: 5, imageIds: [imageId] }).expect(201)).body;
        const order = (await t.http().post('/orders').set(buyer.auth).send({ items: [{ listingId: listing.id, quantity: 1 }], addressId, deliverySpeed: 'same_day' }).expect(201)).body[0];
        await t.http().post(`/orders/${order.id}/pay-deposit`).set(buyer.auth).expect(200);
        await t.http().post(`/orders/${order.id}/seller-confirm`).set(seller.auth).expect(200);
        return (await t.http().get('/admin/deliveries').set(admin.auth).expect(200)).body.find((d: { orderId: string }) => d.orderId === order.id);
      };
      // An independent courier on shift: without a same-day company the task is open to them.
      await t.http().post('/admin/couriers').set(admin.auth).send({ phone: '+962790000196', name: 'مستقل', vehicleType: 'دراجة', vehiclePlate: '1-1', idDocumentId: await doc(admin), licenseDocumentId: await doc(admin) }).expect(201);
      const independent = await t.user('+962790000196', 'courier');
      await t.http().post('/courier/availability').set(independent.auth).send({ available: true }).expect(200);
      const open = await sameDayOrder();
      expect(open).toMatchObject({ speed: 'same_day', company: null });
      expect((await t.http().get('/courier/home').set(independent.auth).expect(200)).body.tasks).toHaveLength(1);

      // With a same-day company for Amman, the next one goes straight to it.
      const { dispatcher } = await appCompany({ governorates: ['amman'], autoSameDay: true });
      const taken = await sameDayOrder();
      expect(taken).toMatchObject({ speed: 'same_day', company: { name: 'السريع للتوصيل' }, status: 'unassigned' });
      expect((await t.http().get('/company/deliveries').set(dispatcher.auth).expect(200)).body.map((d: { id: string }) => d.id)).toEqual([taken.id]);
      expect((await t.http().get('/courier/home').set(independent.auth).expect(200)).body.tasks).toHaveLength(1); // still only the first
      // Next-day orders are not its business unless set to take them too.
      const nextDay = await readyOrder();
      expect((await t.http().get('/admin/deliveries').set(admin.auth).expect(200)).body.find((d: { id: string }) => d.id === nextDay.taskId).company).toBeNull();
    });

    it('stops receiving tasks once switched off', async () => {
      const { company, dispatcher } = await appCompany();
      await t.http().patch(`/admin/delivery-companies/${company.id}`).set(admin.auth).send({ isActive: false }).expect(200);
      const { taskId } = await readyOrder();
      expect((await toCompany(taskId, company.id)).body.code).toBe('company_invalid');
      await t.http().get('/company').set(dispatcher.auth).expect(403);
    });
  });

  describe('a company on its own system (partner API)', () => {
    const apiCompany = async () => (await createCompany({ mode: 'api', name: 'أرامكس', dispatcherPhone: '+962790000185' }).expect(201)).body;
    const partner = (key: string) => ({ 'X-Api-Key': key });

    it('gets a key once, and only that key opens its tasks', async () => {
      const company = await apiCompany();
      expect(company.apiKey).toMatch(/^be3li_[0-9a-f]{48}$/);
      expect(company.hasApiKey).toBe(true);
      // The key itself is not kept, and is never shown again.
      expect(JSON.stringify((await t.http().get('/admin/delivery-companies').set(admin.auth).expect(200)).body)).not.toContain(company.apiKey);
      expect((await t.prisma.deliveryCompany.findUniqueOrThrow({ where: { id: company.id } })).apiKeyHash).not.toContain(company.apiKey);
      await t.http().get('/partner/deliveries').expect(401);
      await t.http().get('/partner/deliveries').set(partner('be3li_wrong')).expect(401);
      await t.http().get('/partner/deliveries').set(partner(company.apiKey)).expect(200);
      // A new key replaces the old one.
      const rotated = (await t.http().post(`/admin/delivery-companies/${company.id}/api-key`).set(admin.auth).expect(200)).body.apiKey;
      await t.http().get('/partner/deliveries').set(partner(company.apiKey)).expect(401);
      await t.http().get('/partner/deliveries').set(partner(rotated)).expect(200);
    });

    it('moves a task step by step, and needs the buyer\'s code to deliver', async () => {
      const company = await apiCompany();
      const { orderId, taskId } = await readyOrder();
      await toCompany(taskId, company.id).expect(200);
      const key = partner(company.apiKey);
      const list = (await t.http().get('/partner/deliveries').set(key).expect(200)).body;
      expect(list).toEqual([expect.objectContaining({ id: taskId, status: 'unassigned', pickup: expect.objectContaining({ name: 'متجر النور' }) })]);
      expect(list[0].courier).toBeUndefined();

      const step = (status: string, body: object = {}) => t.http().post(`/partner/deliveries/${taskId}/status`).set(key).send({ status, ...body });
      expect((await step('picked_up')).body.code).toBe('delivery_state_invalid'); // not accepted yet
      await step('accepted', { driverName: 'أحمد', driverPhone: '+962790000199' }).expect(200);
      await step('picked_up').expect(200);
      expect(await orderStatus(orderId)).toBe('picked_up');
      await step('out_for_delivery').expect(200);
      // The buyer sees the partner's driver.
      expect((await t.http().get(`/orders/${orderId}/delivery`).set(buyer.auth).expect(200)).body.courier).toMatchObject({ name: 'أحمد', phone: '+962790000199' });
      expect((await step('delivered', { code: '0000' })).body.code).toBe('delivery_code_invalid');
      expect((await step('delivered')).body.code).toBe('delivery_code_invalid');
      await step('delivered', { code: await code(orderId) }).expect(200);
      expect(await orderStatus(orderId)).toBe('delivered');
      expect((await t.http().get('/admin/delivery-companies').set(admin.auth).expect(200)).body[0]).toMatchObject({ delivered: 1 });
    });

    it('can send a task back, and cannot touch another company\'s task', async () => {
      const company = await apiCompany();
      const other = (await createCompany({ mode: 'api', name: 'ناقل', contactPhone: '+962790000186', dispatcherPhone: '+962790000187' }).expect(201)).body;
      const { taskId } = await readyOrder();
      await toCompany(taskId, company.id).expect(200);
      await t.http().post(`/partner/deliveries/${taskId}/status`).set(partner(other.apiKey)).send({ status: 'accepted' }).expect(404);
      await t.http().post(`/partner/deliveries/${taskId}/status`).set(partner(company.apiKey)).send({ status: 'rejected' }).expect(200);
      const back = (await t.http().get('/admin/deliveries').set(admin.auth).expect(200)).body.find((d: { id: string }) => d.id === taskId);
      expect(back).toMatchObject({ status: 'unassigned', company: null });
      expect((await t.http().get('/partner/deliveries').set(partner(company.apiKey)).expect(200)).body).toHaveLength(0);
    });
  });
});
