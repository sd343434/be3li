import { addMonth, SubscriptionsService } from '../src/subscriptions/subscriptions.service';
import { createTestApp, type TestApp } from './helpers';

const PNG = (seed: number) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, seed)]);
type Actor = Awaited<ReturnType<TestApp['user']>>;
const DAY = 24 * 60 * 60 * 1000;

describe('Real estate and subscriptions', () => {
  let t: TestApp;
  let subs: SubscriptionsService;
  let admin: Actor;
  let seller: Actor;
  let buyer: Actor;
  let apartments: string;
  let phones: string;
  let plans: { id: string; price: string; maxListings: number | null; nameEn: string }[];
  let seed = 1;

  beforeAll(async () => {
    t = await createTestApp();
    subs = t.app.get(SubscriptionsService);
  });
  afterAll(async () => {
    await t.app.close();
  });

  beforeEach(async () => {
    await t.resetDb();
    admin = await t.user('+962790000001', 'admin');
    seller = await t.user('+962790000130');
    await t.prisma.user.update({ where: { id: seller.id }, data: { role: 'seller', sellerStatus: 'approved', businessName: 'مكتب الدار العقاري' } });
    buyer = await t.user('+962790000131');
    const category = async (body: object) => (await t.http().post('/admin/categories').set(admin.auth).send(body).expect(201)).body.id as string;
    const estate = await category({ slug: 'real-estate', nameAr: 'عقارات', nameEn: 'Real estate', isRealEstate: true });
    apartments = await category({ slug: 'apartments', nameAr: 'شقق', nameEn: 'Apartments', parentId: estate });
    phones = await category({ slug: 'phones', nameAr: 'موبايلات', nameEn: 'Phones' });
    plans = (await t.http().get('/subscription-plans').expect(200)).body;
  });

  const plan = (name: string) => plans.find((p) => p.nameEn === name)!;
  const subscribe = (planId: string, body: object = {}, who: Actor = seller) => t.http().post('/subscription').set(who.auth).send({ planId, ...body });
  const mine = async (who: Actor = seller) => (await t.http().get('/subscription').set(who.auth).expect(200)).body;
  const publish = async (over: object = {}, who: Actor = seller) => {
    const imageId = (await t.http().post('/uploads').query({ purpose: 'listing_image' }).set(who.auth).attach('file', PNG(seed++), 'p.png').expect(201)).body.id;
    return t.http().post('/listings').set(who.auth).send({ categoryId: apartments, market: 'new', title: 'شقة للبيع طابق ثالث', description: 'شقة 120 متر قريبة من الخدمات.', price: '65000', city: 'عمّان', imageIds: [imageId], ...over });
  };
  const visible = async () => ((await t.http().get('/listings').expect(200)).body.items as { title: string }[]).map((l) => l.title);
  const row = () => t.prisma.subscription.findUniqueOrThrow({ where: { userId: seller.id } });
  /** Moves the paid month's end to `daysAgo` days in the past and runs the clock. */
  const endedDaysAgo = async (daysAgo: number) => {
    await t.prisma.subscription.update({ where: { userId: seller.id }, data: { periodEnd: new Date(Date.now() - daysAgo * DAY) } });
    await subs.tick();
  };
  const balance = async () => (await t.prisma.user.findUniqueOrThrow({ where: { id: seller.id } })).walletBalance.toFixed(3);
  const notes = async () => ((await t.http().get('/notifications').set(seller.auth).expect(200)).body.items as { type: string }[]).map((n) => n.type);

  describe('plans', () => {
    it('start with three packages, from 5 dinars', async () => {
      expect(plans.map((p) => [p.nameEn, p.price, p.maxListings])).toEqual([['Basic', '5.000', 3], ['Plus', '10.000', 10], ['Unlimited', '20.000', null]]);
    });

    it('are managed by admins only', async () => {
      const body = { nameAr: 'الذهبية', nameEn: 'Gold', price: 35, maxListings: 50, sortOrder: 4 };
      await t.http().post('/admin/subscription-plans').set(seller.auth).send(body).expect(403);
      const created = (await t.http().post('/admin/subscription-plans').set(admin.auth).send(body).expect(201)).body;
      expect(created).toMatchObject({ price: '35.000', maxListings: 50, isActive: true });
      await t.http().put(`/admin/subscription-plans/${created.id}`).set(admin.auth).send({ ...body, price: 0 }).expect(400);
      // A hidden plan is no longer offered.
      await t.http().put(`/admin/subscription-plans/${created.id}`).set(admin.auth).send({ ...body, isActive: false }).expect(200);
      expect((await t.http().get('/subscription-plans').expect(200)).body).toHaveLength(3);
      expect((await t.http().get('/admin/subscription-plans').set(admin.auth).expect(200)).body).toHaveLength(4);
      expect((await subscribe(created.id)).body.code).toBe('subscription_invalid');
    });
  });

  describe('subscribing', () => {
    it('starts a paid month, by card', async () => {
      expect(await mine()).toMatchObject({ status: 'none', plan: null });
      const res = await subscribe(plan('Basic').id);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ status: 'active', autoRenew: false, listingsUsed: 0, plan: { nameEn: 'Basic' } });
      expect(t.payments.charges).toEqual([expect.objectContaining({ amount: '5.000' })]);
      const end = new Date(res.body.periodEnd).getTime();
      expect(Math.abs(end - addMonth(new Date()).getTime())).toBeLessThan(5000);
      expect(await notes()).toContain('subscription_renewed');
    });

    it('can be paid from the wallet, and not without enough balance', async () => {
      expect((await subscribe(plan('Plus').id, { method: 'wallet' })).body.code).toBe('wallet_insufficient');
      expect((await mine()).status).toBe('none');
      await t.prisma.user.update({ where: { id: seller.id }, data: { walletBalance: 12 } });
      await subscribe(plan('Plus').id, { method: 'wallet' }).expect(200);
      expect(await balance()).toBe('2.000');
      expect(t.payments.charges).toHaveLength(0);
    });

    it('charges nothing when the card is declined', async () => {
      t.payments.declineNext = true;
      expect((await subscribe(plan('Basic').id)).body.code).toBe('payment_failed');
      expect(await t.prisma.subscription.count()).toBe(0);
    });

    it('is for approved sellers only', async () => {
      expect((await subscribe(plan('Basic').id, {}, buyer)).status).toBe(403);
      await t.http().post('/subscription').send({ planId: plan('Basic').id }).expect(401);
      await t.prisma.user.update({ where: { id: seller.id }, data: { sellerStatus: 'suspended' } });
      expect((await subscribe(plan('Basic').id)).status).toBe(403);
      expect(t.payments.charges).toHaveLength(0);
    });

    it('paying again adds a month after the current one', async () => {
      const first = (await subscribe(plan('Basic').id)).body;
      const second = (await subscribe(plan('Basic').id)).body;
      expect(new Date(second.periodEnd).getTime()).toBe(addMonth(new Date(first.periodEnd)).getTime());
      expect(await t.prisma.subscriptionPayment.count()).toBe(2);
    });

    it('adds a month correctly at the end of long months', () => {
      expect(addMonth(new Date('2027-01-31T10:00:00Z')).toISOString()).toBe('2027-02-28T10:00:00.000Z');
      expect(addMonth(new Date('2026-12-15T10:00:00Z')).toISOString()).toBe('2027-01-15T10:00:00.000Z');
    });
  });

  describe('publishing real estate', () => {
    it('needs an active subscription', async () => {
      expect((await publish()).body.code).toBe('real_estate_subscription_required');
      await subscribe(plan('Basic').id).expect(200);
      const res = await publish({ quantity: 5, deliveryEnabled: true });
      expect(res.status).toBe(201);
      // One property, never delivered, and the buyer gets a number to call.
      expect(res.body).toMatchObject({ isRealEstate: true, quantity: 1, deliveryEnabled: false, contact: { phone: '+962790000130' } });
      expect(await visible()).toEqual(['شقة للبيع طابق ثالث']);
    });

    it('does not give out a phone number for ordinary listings', async () => {
      const res = await publish({ categoryId: phones, title: 'موبايل جديد بالكرتونة', description: 'موبايل جديد مع كفالة سنة كاملة.' });
      expect(res.status).toBe(201);
      expect(res.body.contact).toBeNull();
    });

    it('stays within the plan\'s number of listings', async () => {
      await subscribe(plan('Basic').id).expect(200);
      for (let i = 0; i < 3; i++) expect((await publish()).status).toBe(201);
      expect((await publish()).body.code).toBe('subscription_limit_reached');
      expect((await mine()).listingsUsed).toBe(3);
      // Ordinary listings are not counted.
      expect((await publish({ categoryId: phones, title: 'موبايل جديد بالكرتونة', description: 'موبايل جديد مع كفالة سنة كاملة.' })).status).toBe(201);
      // Editing one of them does not need a free place; removing one frees a place.
      const one = (await t.http().get('/seller/listings').set(seller.auth).expect(200)).body.find((l: { isRealEstate: boolean }) => l.isRealEstate);
      await t.http().patch(`/listings/${one.id}`).set(seller.auth).send({ price: '64000' }).expect(200);
      await t.http().delete(`/listings/${one.id}`).set(seller.auth).expect(204);
      expect((await publish()).status).toBe(201);
      // Upgrading opens more room; going back down does not fit.
      await subscribe(plan('Plus').id).expect(200);
      expect((await publish()).status).toBe(201);
      expect((await subscribe(plan('Basic').id)).body.code).toBe('subscription_limit_reached');
    });

    it('cannot be bought online, put in the cart, or auctioned', async () => {
      await subscribe(plan('Basic').id).expect(200);
      const listing = (await publish()).body;
      const address = (await t.http().post('/addresses').set(buyer.auth).send({ label: 'البيت', governorate: 'amman', city: 'عمّان', details: 'شارع المدينة المنورة، بناية 5', phone: '0790000099', lat: 32.04, lng: 35.91 }).expect(201)).body.id;
      const order = await t.http().post('/orders').set(buyer.auth).send({ items: [{ listingId: listing.id, quantity: 1 }], addressId: address });
      expect(order.body.code).toBe('order_invalid');
      const auction = await publish({ listingType: 'auction', auction: { startPrice: '50000', minIncrement: '500', durationDays: 7 } });
      expect(auction.body.code).toBe('listing_invalid');
    });
  });

  describe('when the month ends', () => {
    beforeEach(async () => {
      await subscribe(plan('Basic').id).expect(200);
      expect((await publish()).status).toBe(201);
    });

    it('gives three days: listings stay up, but no new ones', async () => {
      await endedDaysAgo(1);
      expect((await mine()).status).toBe('grace');
      expect(await visible()).toHaveLength(1);
      expect((await publish()).body.code).toBe('real_estate_subscription_required');
      expect(await notes()).toContain('subscription_grace');
      await endedDaysAgo(2.9);
      expect(await visible()).toHaveLength(1);
    });

    it('hides the listings after the three days, and brings them back on renewal', async () => {
      await endedDaysAgo(3.1);
      expect((await mine()).status).toBe('expired');
      expect(await visible()).toHaveLength(0);
      const listing = (await t.http().get('/seller/listings').set(seller.auth).expect(200)).body[0];
      await t.http().get(`/listings/${listing.id}`).expect(404); // gone for the public
      await t.http().get(`/listings/${listing.id}`).set(seller.auth).expect(200); // still the seller's
      expect(await notes()).toContain('subscription_expired');

      const renewed = (await subscribe(plan('Basic').id)).body;
      expect(renewed.status).toBe('active');
      // A lapsed subscription starts a fresh month from today.
      expect(Math.abs(new Date(renewed.periodEnd).getTime() - addMonth(new Date()).getTime())).toBeLessThan(5000);
      expect(await visible()).toHaveLength(1);
    });

    it('a payment during the grace continues from the old end, so the grace days are not free', async () => {
      await endedDaysAgo(2);
      const oldEnd = (await row()).periodEnd;
      const renewed = (await subscribe(plan('Basic').id)).body;
      expect(new Date(renewed.periodEnd).getTime()).toBe(addMonth(oldEnd).getTime());
      expect(renewed.status).toBe('active');
    });

    it('does not announce the same thing twice', async () => {
      await endedDaysAgo(1);
      await subs.tick();
      await subs.tick();
      expect((await notes()).filter((n) => n === 'subscription_grace')).toHaveLength(1);
    });
  });

  describe('automatic renewal from the wallet', () => {
    beforeEach(async () => {
      await subscribe(plan('Basic').id, { autoRenew: true }).expect(200);
      expect((await publish()).status).toBe(201);
    });

    it('renews when the month ends and the balance is enough', async () => {
      await t.prisma.user.update({ where: { id: seller.id }, data: { walletBalance: 8 } });
      await endedDaysAgo(0.01);
      expect((await mine()).status).toBe('active');
      expect(await balance()).toBe('3.000');
      expect((await row()).periodEnd.getTime()).toBeGreaterThan(Date.now() + 27 * DAY);
      expect(await t.prisma.subscriptionPayment.count({ where: { automatic: true } })).toBe(1);
      // Once per month, however often the clock runs.
      await subs.tick();
      expect(await balance()).toBe('3.000');
    });

    it('waits when the balance is short, then renews as soon as the wallet is topped up', async () => {
      await endedDaysAgo(3.5);
      expect((await mine()).status).toBe('expired');
      expect(await visible()).toHaveLength(0);

      await t.http().post('/wallet/topup').set(seller.auth).send({ amount: 3 }).expect(200); // still short
      expect((await mine()).status).toBe('expired');
      await t.http().post('/wallet/topup').set(seller.auth).send({ amount: 5 }).expect(200);
      expect((await mine()).status).toBe('active');
      expect(await balance()).toBe('3.000');
      expect(await visible()).toHaveLength(1);
    });

    it('does nothing when it is switched off', async () => {
      await t.http().put('/subscription/auto-renew').set(seller.auth).send({ autoRenew: false }).expect(200);
      await t.prisma.user.update({ where: { id: seller.id }, data: { walletBalance: 50 } });
      await endedDaysAgo(1);
      expect((await mine()).status).toBe('grace');
      expect(await balance()).toBe('50.000');
      // Switching it back on while a payment is due pays it.
      const on = (await t.http().put('/subscription/auto-renew').set(seller.auth).send({ autoRenew: true }).expect(200)).body;
      expect(on.status).toBe('active');
      expect(await balance()).toBe('45.000');
    });
  });

  it('lists subscribers for admins only', async () => {
    await subscribe(plan('Plus').id).expect(200);
    await t.http().get('/admin/subscriptions').set(seller.auth).expect(403);
    const list = (await t.http().get('/admin/subscriptions').set(admin.auth).expect(200)).body;
    expect(list).toEqual([expect.objectContaining({ businessName: 'مكتب الدار العقاري', planNameEn: 'Plus', status: 'active' })]);
  });
});
