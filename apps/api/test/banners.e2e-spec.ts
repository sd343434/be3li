import { safeLink } from '../src/banners/banners';
import { createTestApp, type TestApp } from './helpers';

const PNG = (seed: number) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, seed)]);
type Actor = Awaited<ReturnType<TestApp['user']>>;

describe('Ad banners', () => {
  let t: TestApp;
  let admin: Actor;
  let buyer: Actor;
  let main: string;
  let sub: string;
  let other: string;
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
    buyer = await t.user('+962790000151');
    const category = async (body: object) => (await t.http().post('/admin/categories').set(admin.auth).send(body).expect(201)).body.id as string;
    main = await category({ slug: 'electronics', nameAr: 'إلكترونيات', nameEn: 'Electronics' });
    sub = await category({ slug: 'audio', nameAr: 'صوتيات', nameEn: 'Audio', parentId: main });
    other = await category({ slug: 'fashion', nameAr: 'أزياء', nameEn: 'Fashion' });
  });

  const image = async (who: Actor = admin, purpose = 'banner_image') => t.http().post('/uploads').query({ purpose }).set(who.auth).attach('file', PNG(seed++), 'b.png');
  const imageId = async () => (await image().then((r) => (expect(r.status).toBe(201), r))).body.id as string;
  const create = async (body: object) => t.http().post('/admin/banners').set(admin.auth).send({ imageId: await imageId(), ...body });
  const shown = async (query: object = {}) => ((await t.http().get('/banners').query(query).expect(200)).body as { title: string }[]).map((b) => b.title);

  it('shows the market banner everywhere, and a category\'s own banner in that category and its sub-categories', async () => {
    await create({ placement: 'home', title: 'عام' }).then((r) => expect(r.status).toBe(201));
    await create({ placement: 'category', categoryId: main, title: 'إلكترونيات' }).then((r) => expect(r.status).toBe(201));
    await create({ placement: 'auctions', title: 'مزادات' }).then((r) => expect(r.status).toBe(201));
    expect(await shown()).toEqual(['عام']);
    expect(await shown({ categoryId: main })).toEqual(['إلكترونيات']);
    expect(await shown({ categoryId: sub })).toEqual(['إلكترونيات']);
    expect(await shown({ categoryId: other })).toEqual(['عام']); // no banner of its own
    expect(await shown({ placement: 'auctions' })).toEqual(['مزادات']);
    expect(await shown({ categoryId: 'nonsense' })).toEqual(['عام']);
  });

  it('serves the banner image publicly, and orders and hides banners as the admin sets', async () => {
    const first = (await create({ placement: 'home', title: 'ثاني', sortOrder: 2 })).body;
    await create({ placement: 'home', title: 'أول', sortOrder: 1 });
    expect(await shown()).toEqual(['أول', 'ثاني']);
    await t.http().get(`/media/${first.imageId}`).expect(200);
    await t.http().patch(`/admin/banners/${first.id}`).set(admin.auth).send({ isActive: false }).expect(200);
    expect(await shown()).toEqual(['أول']);
    expect((await t.http().get('/admin/banners').set(admin.auth).expect(200)).body).toHaveLength(2);
    await t.http().delete(`/admin/banners/${first.id}`).set(admin.auth).expect(204);
    await t.http().delete(`/admin/banners/${first.id}`).set(admin.auth).expect(404);
  });

  it('is managed by admins only, with a banner image only', async () => {
    expect((await image(buyer)).status).toBe(403);
    const id = await imageId();
    await t.http().post('/admin/banners').set(buyer.auth).send({ placement: 'home', imageId: id }).expect(403);
    await t.http().get('/admin/banners').set(buyer.auth).expect(403);
    await t.http().post('/admin/banners').send({ placement: 'home', imageId: id }).expect(401);
    // A picture uploaded for something else cannot become a banner.
    const doc = (await image(buyer, 'seller_document')).body.id;
    expect((await t.http().post('/admin/banners').set(admin.auth).send({ placement: 'home', imageId: doc })).body.code).toBe('banner_invalid');
    expect((await t.http().post('/admin/banners').set(admin.auth).send({ placement: 'category', imageId: id })).body.code).toBe('banner_invalid');
    expect(await t.prisma.banner.count()).toBe(0);
  });

  it('accepts only app paths and https links', async () => {
    expect((await create({ placement: 'home', linkUrl: '/auction/123' })).status).toBe(201);
    expect((await create({ placement: 'home', linkUrl: 'https://be3li.net/offers' })).status).toBe(201);
    for (const linkUrl of ['javascript:alert(1)', 'http://insecure.example', '//evil.example', 'ftp://x']) {
      expect((await create({ placement: 'home', linkUrl })).body.code).toBe('banner_invalid');
    }
    expect(safeLink('')).toBe('');
    expect(await t.prisma.banner.count()).toBe(2);
  });
});
