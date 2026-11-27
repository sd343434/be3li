import { createTestApp, type TestApp } from './helpers';

describe('Categories', () => {
  let t: TestApp;
  let admin: Awaited<ReturnType<TestApp['user']>>;
  let buyer: Awaited<ReturnType<TestApp['user']>>;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.app.close();
  });
  beforeEach(async () => {
    await t.resetDb();
    admin = await t.user('+962790000001', 'admin');
    buyer = await t.user('+962790000040');
  });

  const create = (body: object) => t.http().post('/admin/categories').set(admin.auth).send(body);
  const base = (slug: string, over: object = {}) => ({ slug, nameAr: `تصنيف ${slug}`, nameEn: `Cat ${slug}`, ...over });
  const publicTree = async () => (await t.http().get('/categories').expect(200)).body;

  it('lets only admins manage categories', async () => {
    await t.http().post('/admin/categories').set(buyer.auth).send(base('cars')).expect(403);
    await t.http().get('/admin/categories').set(buyer.auth).expect(403);
    await t.http().post('/admin/categories').send(base('cars')).expect(401);
    expect(await t.prisma.category.count()).toBe(0);
  });

  it('serves the tree publicly, ordered, without sign-in', async () => {
    const b = (await create(base('electronics', { sortOrder: 20 })).expect(201)).body;
    const a = (await create(base('vehicles', { sortOrder: 10 })).expect(201)).body;
    await create(base('cars', { parentId: a.id, sortOrder: 2 })).expect(201);
    await create(base('trucks', { parentId: a.id, sortOrder: 1 })).expect(201);

    const tree = await publicTree();
    expect(tree.map((c: { slug: string }) => c.slug)).toEqual(['vehicles', 'electronics']);
    expect(tree[0].children.map((c: { slug: string }) => c.slug)).toEqual(['trucks', 'cars']);
    expect(tree[1].id).toBe(b.id);
  });

  it('hides inactive categories from the public but not from admins', async () => {
    const parent = (await create(base('vehicles')).expect(201)).body;
    await create(base('cars', { parentId: parent.id })).expect(201);
    await create(base('hidden', { isActive: false })).expect(201);
    expect((await publicTree()).map((c: { slug: string }) => c.slug)).toEqual(['vehicles']);

    await t.http().patch(`/admin/categories/${parent.id}`).set(admin.auth).send({ isActive: false }).expect(200);
    // Hiding a main category hides its sub-categories with it.
    expect(await publicTree()).toEqual([]);
    const all = (await t.http().get('/admin/categories').set(admin.auth).expect(200)).body;
    expect(all).toHaveLength(2);
  });

  it('keeps the tree two levels deep', async () => {
    const parent = (await create(base('vehicles')).expect(201)).body;
    const child = (await create(base('cars', { parentId: parent.id })).expect(201)).body;
    const res = await create(base('sedans', { parentId: child.id }));
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('category_invalid');

    const other = (await create(base('electronics')).expect(201)).body;
    // A category with sub-categories cannot itself become a sub-category.
    await t.http().patch(`/admin/categories/${parent.id}`).set(admin.auth).send({ parentId: other.id }).expect(400);
    await t.http().patch(`/admin/categories/${parent.id}`).set(admin.auth).send({ parentId: parent.id }).expect(400);
    // A sub-category can move to another main category.
    await t.http().patch(`/admin/categories/${child.id}`).set(admin.auth).send({ parentId: other.id }).expect(200);
  });

  it('rejects a duplicate or malformed slug', async () => {
    await create(base('cars')).expect(201);
    expect((await create(base('cars'))).body.code).toBe('category_invalid');
    await create(base('Cars And Trucks')).expect(400);
  });

  it('stores extra fields and rejects a broken definition', async () => {
    const attributesSchema = [
      { key: 'year', labelAr: 'سنة الصنع', labelEn: 'Year', type: 'number', required: true },
      { key: 'mileage', labelAr: 'الكيلومترات', labelEn: 'Mileage', type: 'number', unit: 'km' },
    ];
    const cat = (await create(base('cars', { attributesSchema })).expect(201)).body;
    expect(cat.attributesSchema).toEqual(attributesSchema);

    const bad = await t.http()
      .patch(`/admin/categories/${cat.id}`)
      .set(admin.auth)
      .send({ attributesSchema: [{ key: 'x', labelAr: 'س', labelEn: 'X', type: 'date' }] });
    expect(bad.body.code).toBe('category_invalid');
    expect((await publicTree())[0].attributesSchema).toEqual(attributesSchema);
  });

  it('sub-categories follow the real-estate flag of their main category', async () => {
    const estate = (await create(base('real-estate', { isRealEstate: true })).expect(201)).body;
    const child = (await create(base('apartments', { parentId: estate.id, isRealEstate: false })).expect(201)).body;
    expect(child.isRealEstate).toBe(true);

    await t.http().patch(`/admin/categories/${estate.id}`).set(admin.auth).send({ isRealEstate: false }).expect(200);
    expect((await publicTree())[0].children[0].isRealEstate).toBe(false);
  });

  it('deletes an empty category but not one with sub-categories', async () => {
    const parent = (await create(base('vehicles')).expect(201)).body;
    const child = (await create(base('cars', { parentId: parent.id })).expect(201)).body;
    const blocked = await t.http().delete(`/admin/categories/${parent.id}`).set(admin.auth);
    expect(blocked.status).toBe(409);
    expect(blocked.body.code).toBe('category_has_children');
    await t.http().delete(`/admin/categories/${child.id}`).set(admin.auth).expect(204);
    await t.http().delete(`/admin/categories/${parent.id}`).set(admin.auth).expect(204);
    await t.http().delete(`/admin/categories/${parent.id}`).set(admin.auth).expect(404);
  });
});
