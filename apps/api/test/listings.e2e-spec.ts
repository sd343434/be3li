import { createTestApp, type TestApp } from './helpers';

const ADMIN = '+962790000001';
const PNG = (seed: number) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, seed)]);
const PDF = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(64, 2)]);

type Actor = Awaited<ReturnType<TestApp['user']>>;

describe('Photo listings, search and favorites', () => {
  let t: TestApp;
  let admin: Actor;
  let seller: Actor;
  let buyer: Actor;
  let cats: { phones: string; sofas: string; vehicles: string; cars: string; apartments: string; electronics: string };

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.app.close();
  });

  /** Turns a signed-in buyer into an approved seller, the way the review flow does. */
  const approve = (actor: Actor, businessName = 'متجر النور') =>
    t.prisma.user.update({ where: { id: actor.id }, data: { role: 'seller', sellerStatus: 'approved', businessName } });

  const category = async (body: object) =>
    (await t.http().post('/admin/categories').set(admin.auth).send(body).expect(201)).body.id as string;

  beforeEach(async () => {
    await t.resetDb();
    admin = await t.user(ADMIN, 'admin');
    seller = await t.user('+962790000060');
    buyer = await t.user('+962790000061');
    await approve(seller);
    const electronics = await category({ slug: 'electronics', nameAr: 'إلكترونيات', nameEn: 'Electronics' });
    const furniture = await category({ slug: 'furniture', nameAr: 'أثاث', nameEn: 'Furniture' });
    const vehicles = await category({
      slug: 'vehicles', nameAr: 'سيارات', nameEn: 'Vehicles',
      attributesSchema: [
        { key: 'make', labelAr: 'الشركة', labelEn: 'Make', type: 'text', required: true },
        { key: 'year', labelAr: 'السنة', labelEn: 'Year', type: 'number', required: true },
      ],
    });
    const estate = await category({ slug: 'real-estate', nameAr: 'عقارات', nameEn: 'Real estate', isRealEstate: true });
    cats = {
      electronics,
      vehicles,
      phones: await category({ slug: 'phones', nameAr: 'موبايلات', nameEn: 'Phones', parentId: electronics }),
      sofas: await category({ slug: 'sofas', nameAr: 'كنب', nameEn: 'Sofas', parentId: furniture }),
      cars: await category({ slug: 'cars', nameAr: 'سيارات صغيرة', nameEn: 'Cars', parentId: vehicles }),
      apartments: await category({ slug: 'apartments', nameAr: 'شقق', nameEn: 'Apartments', parentId: estate }),
    };
  });

  let seed = 10;
  const image = async (who: Actor = seller) =>
    (await t.http().post('/uploads').query({ purpose: 'listing_image' }).set(who.auth).attach('file', PNG(seed++), 'p.png').expect(201)).body.id as string;

  const input = async (over: object = {}, who: Actor = seller) => ({
    categoryId: cats.phones,
    market: 'new',
    title: 'سماعات لاسلكية أصلية',
    description: 'سماعات بلوتوث جديدة بالكرتونة مع كفالة سنة.',
    price: '45.500',
    city: 'عمّان',
    imageIds: [await image(who)],
    ...over,
  });

  const publish = async (over: object = {}, who: Actor = seller) =>
    t.http().post('/listings').set(who.auth).send(await input(over, who));

  const search = async (query: object = {}) => (await t.http().get('/listings').query(query).expect(200)).body;
  const titles = async (query: object = {}) => (await search(query)).items.map((l: { title: string }) => l.title);

  describe('publishing', () => {
    it('lets an approved seller publish, and shows the listing to everyone', async () => {
      const res = await publish();
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({
        title: 'سماعات لاسلكية أصلية', price: '45.500', market: 'new', listingType: 'photo', condition: null,
        deliveryEnabled: true, quantity: 1, status: 'active',
        seller: { businessName: 'متجر النور', verified: true },
        category: { nameAr: 'موبايلات' },
      });
      expect(res.body.imageIds).toHaveLength(1);

      // Public: no sign-in needed for search, detail, or the photo itself.
      expect(await titles()).toEqual(['سماعات لاسلكية أصلية']);
      await t.http().get(`/listings/${res.body.id}`).expect(200);
      const photo = await t.http().get(`/media/${res.body.imageIds[0]}`).expect(200);
      expect(photo.headers['content-type']).toBe('image/png');
      expect(photo.headers['cache-control']).toContain('public');
    });

    it.each([
      ['a buyer', async () => buyer],
      ['a seller still under review', async () => { await t.prisma.user.update({ where: { id: buyer.id }, data: { role: 'seller', sellerStatus: 'pending' } }); return buyer; }],
      ['a suspended seller', async () => { await t.prisma.user.update({ where: { id: buyer.id }, data: { role: 'seller', sellerStatus: 'suspended' } }); return buyer; }],
      ['an admin', async () => admin],
    ])('refuses %s', async (_name, actor) => {
      const who = await actor();
      const res = await t.http().post('/listings').set(who.auth).send(await input({ imageIds: ['00000000-0000-4000-8000-000000000000'] }));
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('seller_not_approved');
      expect(await t.prisma.listing.count()).toBe(0);
    });

    it('refuses publishing without sign-in', async () => {
      await t.http().post('/listings').send({}).expect(401);
    });

    it('requires a condition for used items and refuses one for new items', async () => {
      expect((await publish({ market: 'used' })).body.code).toBe('listing_invalid');
      expect((await publish({ market: 'new', condition: 'good' })).body.code).toBe('listing_invalid');
      const ok = await publish({ market: 'used', condition: 'very_good' });
      expect(ok.status).toBe(201);
      expect(ok.body.condition).toBe('very_good');
    });

    it.each([
      ['no photos', { imageIds: [] }],
      ['eleven photos', { imageIds: Array.from({ length: 11 }, (_, i) => `00000000-0000-4000-8000-0000000000${String(i).padStart(2, '0')}`) }],
      ['a zero price', { price: '0' }],
      ['a negative price', { price: '-5' }],
      ['a price with four decimals', { price: '1.2345' }],
      ['a price that is not a number', { price: 'cheap' }],
      ['a two-letter title', { title: 'هي' }],
      ['a very short description', { description: 'جديد' }],
      ['no city', { city: '' }],
      ['an unknown market', { market: 'auction' }],
      ['a zero quantity', { quantity: 0 }],
    ])('refuses a listing with %s', async (_name, over) => {
      expect((await publish(over)).status).toBe(400);
      expect(await t.prisma.listing.count()).toBe(0);
    });

    it("refuses another seller's photo, a private document, and a photo already in use", async () => {
      const other = await t.user('+962790000062');
      await approve(other, 'متجر ثاني');
      expect((await publish({ imageIds: [await image(other)] })).body.code).toBe('listing_invalid');

      const doc = (await t.http().post('/uploads').set(seller.auth).attach('file', PNG(99), 'id.png').expect(201)).body.id;
      expect((await publish({ imageIds: [doc] })).body.code).toBe('listing_invalid');

      const shared = await image();
      await publish({ imageIds: [shared] }).then((r) => expect(r.status).toBe(201));
      expect((await publish({ imageIds: [shared] })).body.code).toBe('listing_invalid');
      expect((await publish({ imageIds: [shared, shared] })).status).toBe(400);
    });

    it('accepts only images as listing photos, and keeps documents private', async () => {
      const pdf = await t.http().post('/uploads').query({ purpose: 'listing_image' }).set(seller.auth).attach('file', PDF, 'a.pdf');
      expect(pdf.body.code).toBe('upload_invalid');
      const doc = (await t.http().post('/uploads').set(seller.auth).attach('file', PNG(98), 'id.png').expect(201)).body.id;
      await t.http().get(`/media/${doc}`).expect(404);
    });

    it('needs a sub-category when the category has them, and an active category', async () => {
      expect((await publish({ categoryId: cats.electronics })).body.code).toBe('listing_invalid');
      await t.http().patch(`/admin/categories/${cats.phones}`).set(admin.auth).send({ isActive: false }).expect(200);
      expect((await publish()).body.code).toBe('listing_invalid');
      expect((await publish({ categoryId: '00000000-0000-4000-8000-000000000000' })).body.code).toBe('listing_invalid');
    });

    it("checks the category's extra fields, inherited from the main category", async () => {
      const car = { categoryId: cats.cars, title: 'تويوتا كورولا نظيفة', description: 'سيارة بحالة ممتازة فحص كامل.', market: 'used', condition: 'excellent', price: 9500 };
      expect((await publish(car)).body.code).toBe('listing_invalid');
      expect((await publish({ ...car, attributes: { make: 'Toyota', year: 'old' } })).body.code).toBe('listing_invalid');
      const ok = await publish({ ...car, attributes: { make: 'Toyota', year: '2019', injected: 'x' } });
      expect(ok.status).toBe(201);
      expect(ok.body.attributes).toEqual({ make: 'Toyota', year: 2019 });
      expect(ok.body.attributesSchema.map((f: { key: string }) => f.key)).toEqual(['make', 'year']);
      expect(ok.body.price).toBe('9500.000');
    });

    it('does not accept real-estate listings while no subscription exists', async () => {
      const res = await publish({ categoryId: cats.apartments, title: 'شقة للبيع طابق ثالث', description: 'شقة 120 متر قريبة من الخدمات.' });
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('real_estate_subscription_required');
    });

    it('blocks food and restaurant content, in any spelling', async () => {
      for (const title of ['مطعم للبيع مع المعدات', 'وَجبات جاهزة يومياً', 'Best PIZZA in town']) {
        const res = await publish({ title });
        expect(res.status).toBe(422);
        expect(res.body.code).toBe('content_not_allowed');
      }
      expect((await publish({ description: 'عرض خاص من أفضل مطاعم المدينة اليوم.' })).status).toBe(422);
      // A word that merely contains a banned word is fine.
      expect((await publish({ title: 'برجراف خشب للرسم الهندسي' })).status).toBe(201);
    });
  });

  describe('editing and deleting', () => {
    it('lets the owner edit, and nobody else', async () => {
      const { body: listing } = await publish();
      const other = await t.user('+962790000062');
      await approve(other, 'متجر ثاني');
      await t.http().patch(`/listings/${listing.id}`).set(other.auth).send({ price: '1' }).expect(404);
      await t.http().patch(`/listings/${listing.id}`).set(buyer.auth).send({ price: '1' }).expect(403);

      const res = await t.http().patch(`/listings/${listing.id}`).set(seller.auth).send({ price: '39.9', title: 'سماعات لاسلكية — عرض' });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ price: '39.900', title: 'سماعات لاسلكية — عرض', market: 'new' });
      expect(await titles({ q: 'عرض' })).toEqual(['سماعات لاسلكية — عرض']);
    });

    it('applies the publishing rules to edits too', async () => {
      const { body: listing } = await publish();
      const patch = (body: object) => t.http().patch(`/listings/${listing.id}`).set(seller.auth).send(body);
      expect((await patch({ market: 'used' })).body.code).toBe('listing_invalid');
      expect((await patch({ title: 'مطعم صغير للبيع' })).body.code).toBe('content_not_allowed');
      expect((await patch({ categoryId: cats.apartments })).body.code).toBe('real_estate_subscription_required');
      expect((await patch({ market: 'used', condition: 'good' })).status).toBe(200);
      // Going back to new clears the condition.
      expect((await patch({ market: 'new' })).body.condition).toBeNull();
    });

    it('replaces photos in the given order', async () => {
      const { body: listing } = await publish();
      const [a, b] = [await image(), await image()];
      const res = await t.http().patch(`/listings/${listing.id}`).set(seller.auth).send({ imageIds: [b, listing.imageIds[0], a] }).expect(200);
      expect(res.body.imageIds).toEqual([b, listing.imageIds[0], a]);
      expect(res.body.coverImageId).toBe(b);
    });

    it('deleting removes the listing from the public and from the seller list', async () => {
      const { body: listing } = await publish();
      await t.http().delete(`/listings/${listing.id}`).set(buyer.auth).expect(403);
      await t.http().delete(`/listings/${listing.id}`).set(seller.auth).expect(204);
      expect(await titles()).toEqual([]);
      await t.http().get(`/listings/${listing.id}`).expect(404);
      expect((await t.http().get('/seller/listings').set(seller.auth).expect(200)).body).toEqual([]);
      await t.http().delete(`/listings/${listing.id}`).set(seller.auth).expect(404);
    });
  });

  describe('search and filters', () => {
    beforeEach(async () => {
      await publish({ title: 'سماعات لاسلكية أصلية', price: '45', city: 'عمّان' });
      await publish({ title: 'آيفون 15 برو مستعمل', market: 'used', condition: 'excellent', price: '700', city: 'إربد' });
      await publish({ categoryId: cats.sofas, title: 'كنبة زاوية مودرن', description: 'كنبة زاوية قماش تركي لون رمادي.', market: 'used', condition: 'needs_repair', price: '120', city: 'الزرقاء' });
      await publish({ categoryId: cats.sofas, title: 'طاولة سفرة خشب', description: 'طاولة سفرة ستة كراسي خشب زان.', price: '250', city: 'عمان' });
    });

    it('lists newest first and counts results', async () => {
      const page = await search();
      expect(page.total).toBe(4);
      expect(page.items[0].title).toBe('طاولة سفرة خشب');
      expect(page.items[0].coverImageId).toBeTruthy();
    });

    it('matches singular with plural, and with or without «ال»', async () => {
      // (Two listings mention headphones: one in its title, one in its description.)
      expect(await titles({ q: 'سماعه' })).toContain('سماعات لاسلكية أصلية');
      expect(await titles({ q: 'السماعات' })).toContain('سماعات لاسلكية أصلية');
      expect(await titles({ q: 'اللاسلكيات' })).toEqual(['سماعات لاسلكية أصلية']);
      expect(await titles({ q: 'كنبات' })).toEqual(['كنبة زاوية مودرن']);
      expect(await titles({ q: 'الكنبة' })).toEqual(['كنبة زاوية مودرن']);
    });

    it('forgives a spelling mistake when nothing matches as typed, and says so', async () => {
      const page = (await t.http().get('/listings').query({ q: 'لاسلكيط' }).expect(200)).body;
      expect(page.items.map((l: { title: string }) => l.title)).toEqual(['سماعات لاسلكية أصلية']);
      expect(page.approximate).toBe(true);
      expect((await t.http().get('/listings').query({ q: 'ايفوون' }).expect(200)).body.items).toHaveLength(1);
      // An exact match is never mixed with look-alikes.
      expect((await t.http().get('/listings').query({ q: 'كنبة' }).expect(200)).body.approximate).toBe(false);
      // Something unrelated still finds nothing, and the other filters still apply.
      expect(await titles({ q: 'طيارة ورقية' })).toEqual([]);
      expect(await titles({ q: 'لاسلكيط', market: 'used' })).toEqual([]);
    });

    it('finds Arabic text however hamzas, taa marbuta and diacritics are typed', async () => {
      expect(await titles({ q: 'ايفون' })).toEqual(['آيفون 15 برو مستعمل']);
      expect(await titles({ q: 'أيفون ١٥' })).toEqual(['آيفون 15 برو مستعمل']);
      expect(await titles({ q: 'كنبه زاويه' })).toEqual(['كنبة زاوية مودرن']);
      expect(await titles({ q: 'كَنَبَة' })).toEqual(['كنبة زاوية مودرن']);
      expect(await titles({ q: 'اصليه' })).toEqual(['سماعات لاسلكية أصلية']);
      // Every word must match; the description is searched too.
      expect(await titles({ q: 'كنبة خشب' })).toEqual([]);
      expect(await titles({ q: 'تركي' })).toEqual(['كنبة زاوية مودرن']);
      expect(await titles({ q: 'ثلاجة' })).toEqual([]);
    });

    it('filters by market, category (with sub-categories), price, city and condition', async () => {
      expect(await titles({ market: 'used' })).toHaveLength(2);
      expect((await titles({ market: 'new' })).sort()).toEqual(['سماعات لاسلكية أصلية', 'طاولة سفرة خشب'].sort());
      expect(await titles({ categoryId: cats.electronics })).toHaveLength(2);
      expect(await titles({ categoryId: cats.sofas })).toHaveLength(2);
      expect(await titles({ priceMin: 100, priceMax: 250 })).toHaveLength(2);
      expect(await titles({ priceMax: 45 })).toEqual(['سماعات لاسلكية أصلية']);
      // «عمّان» and «عمان» are the same city.
      expect(await titles({ city: 'عمان' })).toHaveLength(2);
      expect(await titles({ condition: 'needs_repair' })).toEqual(['كنبة زاوية مودرن']);
      expect(await titles({ market: 'used', categoryId: cats.electronics, q: 'برو' })).toEqual(['آيفون 15 برو مستعمل']);
    });

    it('sorts by price when asked', async () => {
      expect(await titles({ sort: 'cheapest' })).toEqual(['سماعات لاسلكية أصلية', 'كنبة زاوية مودرن', 'طاولة سفرة خشب', 'آيفون 15 برو مستعمل']);
    });

    it('pages results and rejects bad filters', async () => {
      for (let i = 0; i < 18; i++) await publish({ title: `شاحن سريع رقم ${i}` });
      const first = await search();
      expect(first).toMatchObject({ total: 22, page: 1, pageSize: 20 });
      expect(first.items).toHaveLength(20);
      expect((await search({ page: 2 })).items).toHaveLength(2);
      await t.http().get('/listings').query({ market: 'old' }).expect(400);
      await t.http().get('/listings').query({ priceMin: 'cheap' }).expect(400);
    });
  });

  describe('visibility', () => {
    it("hides a suspended seller's listings and brings them back on reinstatement", async () => {
      const { body: listing } = await publish();
      await t.http().post(`/admin/sellers/${seller.id}/suspend`).set(admin.auth).send({ reason: 'بلاغات متكررة' }).expect(200);
      expect(await titles()).toEqual([]);
      await t.http().get(`/listings/${listing.id}`).expect(404);
      // The seller still sees their own listing.
      await t.http().get(`/listings/${listing.id}`).set(seller.auth).expect(200);
      await t.http().post(`/admin/sellers/${seller.id}/reinstate`).set(admin.auth).expect(200);
      expect(await titles()).toHaveLength(1);
    });

    it('hides listings of a hidden category', async () => {
      await publish();
      await t.http().patch(`/admin/categories/${cats.electronics}`).set(admin.auth).send({ isActive: false }).expect(200);
      expect(await titles()).toEqual([]);
    });

    it('lets admins hide a listing with a reason, tell the seller, and restore it', async () => {
      const { body: listing } = await publish();
      await t.http().post(`/admin/listings/${listing.id}/hide`).set(seller.auth).send({ reason: 'سبب للتجربة' }).expect(403);
      await t.http().post(`/admin/listings/${listing.id}/hide`).set(admin.auth).send({}).expect(400);
      const hidden = await t.http().post(`/admin/listings/${listing.id}/hide`).set(admin.auth).send({ reason: 'صور مش واضحة' }).expect(200);
      expect(hidden.body).toMatchObject({ status: 'hidden', hiddenReason: 'صور مش واضحة' });

      expect(await titles()).toEqual([]);
      await t.http().get(`/listings/${listing.id}`).expect(404);
      await t.http().get(`/listings/${listing.id}`).set(buyer.auth).expect(404);
      const mine = await t.http().get(`/listings/${listing.id}`).set(seller.auth).expect(200);
      expect(mine.body.hiddenReason).toBe('صور مش واضحة');
      const notes = (await t.http().get('/notifications').set(seller.auth).expect(200)).body.items;
      expect(notes[0]).toMatchObject({ type: 'listing_hidden', data: { reason: 'صور مش واضحة', title: listing.title } });

      const all = await t.http().get('/admin/listings').set(admin.auth).expect(200);
      expect(all.body.items[0]).toMatchObject({ status: 'hidden', seller: { businessName: 'متجر النور' } });
      expect((await t.http().get('/admin/listings').query({ status: 'active' }).set(admin.auth)).body.total).toBe(0);

      await t.http().post(`/admin/listings/${listing.id}/hide`).set(admin.auth).send({ reason: 'مرة ثانية' }).expect(404);
      await t.http().post(`/admin/listings/${listing.id}/restore`).set(admin.auth).expect(200);
      expect(await titles()).toHaveLength(1);
    });
  });

  describe('favorites', () => {
    it('adds, lists and removes favorites, per user', async () => {
      const { body: a } = await publish();
      const { body: b } = await publish({ title: 'شاحن سريع أصلي' });
      await t.http().put(`/favorites/${a.id}`).expect(401);
      await t.http().put(`/favorites/${a.id}`).set(buyer.auth).expect(204);
      await t.http().put(`/favorites/${a.id}`).set(buyer.auth).expect(204); // twice is fine
      await t.http().put(`/favorites/${b.id}`).set(buyer.auth).expect(204);

      const list = (await t.http().get('/favorites').set(buyer.auth).expect(200)).body;
      expect(list.map((l: { id: string }) => l.id).sort()).toEqual([a.id, b.id].sort());
      expect((await t.http().get('/favorites/ids').set(buyer.auth)).body.sort()).toEqual([a.id, b.id].sort());
      expect((await t.http().get('/favorites').set(seller.auth)).body).toEqual([]);

      await t.http().delete(`/favorites/${a.id}`).set(buyer.auth).expect(204);
      expect((await t.http().get('/favorites/ids').set(buyer.auth)).body).toEqual([b.id]);
    });

    it('cannot favorite a listing that is not on sale, and drops hidden ones from the list', async () => {
      const { body: listing } = await publish();
      await t.http().put('/favorites/00000000-0000-4000-8000-000000000000').set(buyer.auth).expect(404);
      await t.http().put(`/favorites/${listing.id}`).set(buyer.auth).expect(204);
      await t.http().post(`/admin/listings/${listing.id}/hide`).set(admin.auth).send({ reason: 'صور مش واضحة' }).expect(200);
      expect((await t.http().get('/favorites').set(buyer.auth)).body).toEqual([]);
      await t.http().put(`/favorites/${listing.id}`).set(buyer.auth).expect(404);
    });
  });

  describe('platform settings', () => {
    it('serves the currency publicly and lets only admins change it to a real one', async () => {
      expect((await t.http().get('/settings').expect(200)).body).toMatchObject({ country: 'JO', currency: 'JOD', depositPercent: 10, deliveryFeeMode: 'distance', sameDayExtraFee: 1, sameDayEnabled: true, cardPaymentsEnabled: true, cliqAlias: '', cliqName: '' });
      await t.http().patch('/admin/settings').set(seller.auth).send({ currency: 'USD' }).expect(403);
      expect((await t.http().patch('/admin/settings').set(admin.auth).send({ currency: 'usd' }).expect(200)).body.currency).toBe('USD');
      expect((await t.http().get('/settings')).body.currency).toBe('USD');
      expect((await t.http().patch('/admin/settings').set(admin.auth).send({ currency: 'ZZ1' })).body.code).toBe('settings_invalid');
      expect((await t.http().get('/settings')).body.currency).toBe('USD');
    });

    it('sets the shop name when a seller application is approved', async () => {
      const applicant = await t.user('+962790000063');
      const idDocumentId = (await t.http().post('/uploads').set(applicant.auth).attach('file', PNG(97), 'id.png').expect(201)).body.id;
      const app = (await t.http().post('/seller/application').set(applicant.auth).send({
        businessName: 'محل أبو خالد', contactPhone: '+962790000099', governorate: 'amman', city: 'إربد', address: 'شارع الحصن 4', activityType: 'أثاث',
        idDocumentId, pickupLat: 32.55, pickupLng: 35.85, pickupAddress: 'قرب الدوار الثاني',
      }).expect(201)).body;
      await t.http().post(`/admin/seller-applications/${app.id}/approve`).set(admin.auth).expect(200);
      expect((await t.http().get('/me').set(applicant.auth)).body.businessName).toBe('محل أبو خالد');
      const listing = await publish({}, applicant);
      expect(listing.body.seller.businessName).toBe('محل أبو خالد');
    });
  });
});
