import { createTestApp, type TestApp } from './helpers';

const ADMIN = '+962790000001';
const RIYADH = { id: 'riyadh', ar: 'الرياض', en: 'Riyadh' };
const MAKKAH = { id: 'makkah', ar: 'مكة المكرمة', en: 'Makkah' };

describe('The country a platform works in', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.app.close();
  });
  beforeEach(async () => {
    await t.resetDb();
  });

  const address = (over: object = {}) => ({ label: 'البيت', governorate: 'amman', city: 'المدينة', details: 'الشارع الرئيسي، بناية 7', phone: '0790000033', lat: 24.7, lng: 46.7, ...over });

  it('starts as Jordan, with its governorates, dinar and local numbers', async () => {
    const settings = (await t.http().get('/settings').expect(200)).body;
    expect(settings).toMatchObject({ country: 'JO', currency: 'JOD' });
    expect(settings.regions).toHaveLength(12);
    expect(settings.regions[0]).toEqual({ id: 'amman', ar: 'عمّان', en: 'Amman' });
    // A number written the local way is a Jordanian one.
    expect((await t.http().post('/auth/otp/request').send({ phone: '0790000033' }).expect(200)).body.phone).toBe('+962790000033');
  });

  it('moves to another country: its currency, its regions, its local numbers', async () => {
    const admin = await t.user(ADMIN, 'admin');
    const saved = await t.http().patch('/admin/settings').set(admin.auth).send({ country: 'sa', currency: 'SAR', regions: [RIYADH, MAKKAH] });
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ country: 'SA', currency: 'SAR', regions: [RIYADH, MAKKAH] });
    expect((await t.http().get('/settings').expect(200)).body).toMatchObject({ country: 'SA', currency: 'SAR', regions: [RIYADH, MAKKAH] });

    // Local numbers are Saudi now; a Jordanian local number no longer reads as a phone.
    expect((await t.http().post('/auth/otp/request').send({ phone: '0551234567' }).expect(200)).body.phone).toBe('+966551234567');
    expect((await t.http().post('/auth/otp/request').send({ phone: '0790000044' })).body.code).toBe('phone_invalid');
    // International numbers work from anywhere.
    const buyer = await t.user('+962790000033');

    // Addresses are in the new country's regions.
    expect((await t.http().post('/addresses').set(buyer.auth).send(address())).status).toBe(400);
    const made = await t.http().post('/addresses').set(buyer.auth).send(address({ governorate: 'riyadh', phone: '0551234567' }));
    expect(made.status).toBe(201);
    expect(made.body).toMatchObject({ governorate: 'riyadh', phone: '+966551234567' });
    // So are the areas a delivery company covers.
    const company = { name: 'ناقل السريع', mode: 'app', contactPhone: '0551112222', dispatcherPhone: '0551113333' };
    expect((await t.http().post('/admin/delivery-companies').set(admin.auth).send({ ...company, governorates: ['amman'] })).status).toBe(400);
    expect((await t.http().post('/admin/delivery-companies').set(admin.auth).send({ ...company, governorates: ['makkah'] })).status).toBe(201);
  });

  it('refuses a country, a currency or regions that make no sense', async () => {
    const admin = await t.user(ADMIN, 'admin');
    const patch = (body: object) => t.http().patch('/admin/settings').set(admin.auth).send(body);
    expect((await patch({ country: 'ZZ' })).body.code).toBe('settings_invalid');
    expect((await patch({ country: 'Jordan' })).status).toBe(400);
    expect((await patch({ regions: [] })).status).toBe(400);
    expect((await patch({ regions: [RIYADH, { ...MAKKAH, id: 'riyadh' }] })).body.code).toBe('settings_invalid');
    expect((await patch({ regions: [{ id: 'Bad Id', ar: 'س', en: 'S' }] })).body.code).toBe('settings_invalid');
    expect((await patch({ regions: [{ id: 'x', ar: '', en: 'X' }] })).status).toBe(400);
    // Nothing was changed by the refused attempts.
    expect((await t.http().get('/settings')).body).toMatchObject({ country: 'JO', currency: 'JOD' });
    // Only an admin changes them.
    const buyer = await t.user('+962790000033');
    await t.http().patch('/admin/settings').set(buyer.auth).send({ country: 'SA' }).expect(403);
  });
});
