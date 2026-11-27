import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createTestApp, type TestApp } from './helpers';

const PNG = (seed: number) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, seed)]);
const video = (name: string) => readFileSync(join(__dirname, 'fixtures', name));
type Actor = Awaited<ReturnType<TestApp['user']>>;

describe('Reels', () => {
  let t: TestApp;
  let admin: Actor;
  let seller: Actor;
  let buyer: Actor;
  let categoryId: string;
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
    seller = await t.user('+962790000110');
    await t.prisma.user.update({ where: { id: seller.id }, data: { role: 'seller', sellerStatus: 'approved', businessName: 'متجر النور' } });
    buyer = await t.user('+962790000111');
    categoryId = (await t.http().post('/admin/categories').set(admin.auth).send({ slug: 'electronics', nameAr: 'إلكترونيات', nameEn: 'Electronics' }).expect(201)).body.id;
  });

  const uploadVideo = (who: Actor, file = 'short.mp4', name = 'reel.mp4') =>
    t.http().post('/uploads').query({ purpose: 'listing_video' }).set(who.auth).attach('file', video(file), name);
  const image = async (who: Actor = seller) =>
    (await t.http().post('/uploads').query({ purpose: 'listing_image' }).set(who.auth).attach('file', PNG(seed++), 'c.png').expect(201)).body.id as string;
  const videoId = async (who: Actor = seller) => (await uploadVideo(who).expect(201)).body.id as string;

  const reelInput = async (over: object = {}) => ({
    listingType: 'reel', categoryId, market: 'new', title: 'سماعات لاسلكية أصلية', description: 'سماعات بلوتوث جديدة مع كفالة سنة.',
    price: '45.5', city: 'عمّان', imageIds: [await image()], videoId: await videoId(), ...over,
  });
  const publish = async (over: object = {}) => t.http().post('/listings').set(seller.auth).send(await reelInput(over));
  const feed = async (query: object = {}) => (await t.http().get('/reels').query(query).expect(200)).body;

  describe('uploading a video', () => {
    it('accepts a short MP4 from an approved seller', async () => {
      const res = await uploadVideo(seller).expect(201);
      expect(res.body.mimeType).toBe('video/mp4');
      const row = await t.prisma.upload.findUniqueOrThrow({ where: { id: res.body.id } });
      expect(row.purpose).toBe('listing_video');
      expect(row.durationSeconds).toBeCloseTo(2, 1);
    });

    it('allows up to two minutes and refuses anything longer', async () => {
      await uploadVideo(seller, 'almost.mp4').expect(201);
      const res = await uploadVideo(seller, 'long.mp4');
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('video_too_long');
      expect(await t.prisma.upload.count()).toBe(1);
    });

    it('decides from the content: a renamed image or a broken file is not a video', async () => {
      const fake = await t.http().post('/uploads').query({ purpose: 'listing_video' }).set(seller.auth).attach('file', PNG(1), 'reel.mp4');
      expect(fake.body.code).toBe('upload_invalid');
      const truncated = await t.http().post('/uploads').query({ purpose: 'listing_video' }).set(seller.auth).attach('file', video('short.mp4').subarray(0, 40), 'reel.mp4');
      expect(truncated.body.code).toBe('upload_invalid');
      // A real video under another name is still a video.
      await uploadVideo(seller, 'short.mp4', 'holiday.txt').expect(201);
    });

    it('is for approved sellers only', async () => {
      expect((await uploadVideo(buyer)).body.code).toBe('seller_not_approved');
      await t.prisma.user.update({ where: { id: seller.id }, data: { sellerStatus: 'suspended' } });
      expect((await uploadVideo(seller)).status).toBe(403);
      await t.http().post('/uploads').query({ purpose: 'listing_video' }).attach('file', video('short.mp4'), 'r.mp4').expect(401);
      expect(await t.prisma.upload.count()).toBe(0);
    });

    it('does not let a video stand in for a photo or a document', async () => {
      const asImage = await t.http().post('/uploads').query({ purpose: 'listing_image' }).set(seller.auth).attach('file', video('short.mp4'), 'p.png');
      expect(asImage.body.code).toBe('upload_invalid');
      const asDocument = await t.http().post('/uploads').set(seller.auth).attach('file', video('short.mp4'), 'id.png');
      expect(asDocument.body.code).toBe('upload_invalid');
    });
  });

  describe('serving media', () => {
    it('serves the video publicly and answers byte ranges', async () => {
      const id = await videoId();
      const whole = await t.http().get(`/media/${id}`).buffer(true).parse((res, cb) => { const chunks: Buffer[] = []; res.on('data', (c: Buffer) => chunks.push(c)); res.on('end', () => cb(null, Buffer.concat(chunks))); }).expect(200);
      const original = video('short.mp4');
      expect(whole.headers['content-type']).toBe('video/mp4');
      expect(whole.headers['accept-ranges']).toBe('bytes');
      expect(Buffer.compare(whole.body, original)).toBe(0);

      const part = await t.http().get(`/media/${id}`).set('Range', 'bytes=10-109').buffer(true).parse((res, cb) => { const chunks: Buffer[] = []; res.on('data', (c: Buffer) => chunks.push(c)); res.on('end', () => cb(null, Buffer.concat(chunks))); }).expect(206);
      expect(part.headers['content-range']).toBe(`bytes 10-109/${original.length}`);
      expect(Buffer.compare(part.body, original.subarray(10, 110))).toBe(0);

      const tail = await t.http().get(`/media/${id}`).set('Range', 'bytes=-50').expect(206);
      expect(tail.headers['content-range']).toBe(`bytes ${original.length - 50}-${original.length - 1}/${original.length}`);
      const open = await t.http().get(`/media/${id}`).set('Range', `bytes=${original.length - 5}-`).expect(206);
      expect(open.headers['content-length']).toBe('5');
      await t.http().get(`/media/${id}`).set('Range', `bytes=${original.length + 10}-`).expect(416);
    });

    it('keeps the private download route closed to videos', async () => {
      const id = await videoId();
      await t.http().get(`/uploads/${id}`).set(seller.auth).expect(404);
    });
  });

  describe('publishing a reel', () => {
    it('creates a listing with a video and a cover, shown in the reels feed and in search', async () => {
      const res = await publish();
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ listingType: 'reel', title: 'سماعات لاسلكية أصلية', price: '45.500' });
      expect(res.body.videoId).toBeTruthy();
      expect(res.body.coverImageId).toBeTruthy();
      expect(res.body.imageIds).toEqual([res.body.coverImageId]);

      const reels = await feed();
      expect(reels.total).toBe(1);
      expect(reels.items[0]).toMatchObject({ id: res.body.id, videoId: res.body.videoId, quantity: 1, seller: { businessName: 'متجر النور', verified: true } });
      // It is a normal listing everywhere else too.
      const search = (await t.http().get('/listings').expect(200)).body;
      expect(search.items[0]).toMatchObject({ listingType: 'reel', videoId: res.body.videoId });
      expect((await t.http().get('/listings').query({ listingType: 'photo' })).body.total).toBe(0);
      expect((await t.http().get('/listings').query({ listingType: 'reel' })).body.total).toBe(1);
    });

    it.each([
      ['no video', { videoId: undefined }],
      ['an unknown video', { videoId: '00000000-0000-4000-8000-000000000000' }],
      ['no cover', { imageIds: [] }],
    ])('refuses a reel with %s', async (_name, over) => {
      expect((await publish(over)).status).toBe(400);
      expect(await t.prisma.listing.count()).toBe(0);
    });

    it('takes exactly one cover image', async () => {
      const res = await publish({ imageIds: [await image(), await image()] });
      expect(res.body.code).toBe('listing_invalid');
    });

    it("refuses another seller's video, an image passed as the video, and a video already used", async () => {
      const other = await t.user('+962790000112');
      await t.prisma.user.update({ where: { id: other.id }, data: { role: 'seller', sellerStatus: 'approved', businessName: 'متجر ثاني' } });
      expect((await publish({ videoId: await videoId(other) })).body.code).toBe('listing_invalid');
      expect((await publish({ videoId: await image() })).body.code).toBe('listing_invalid');
      const shared = await videoId();
      expect((await publish({ videoId: shared })).status).toBe(201);
      expect((await publish({ videoId: shared })).body.code).toBe('listing_invalid');
    });

    it('does not let a photo listing carry a video, or a video sit among the photos', async () => {
      expect((await publish({ listingType: 'photo' })).body.code).toBe('listing_invalid');
      expect((await publish({ listingType: 'photo', videoId: undefined, imageIds: [await videoId()] })).body.code).toBe('listing_invalid');
    });

    it('applies the usual publishing rules: approved sellers, no food', async () => {
      const res = await t.http().post('/listings').set(buyer.auth).send(await reelInput());
      expect(res.body.code).toBe('seller_not_approved');
      expect((await publish({ title: 'مطعم شاورما للبيع' })).body.code).toBe('content_not_allowed');
    });

    it('keeps the video when the cover is replaced, and still needs exactly one cover', async () => {
      const { body: reel } = await publish();
      const cover = await image();
      const updated = await t.http().patch(`/listings/${reel.id}`).set(seller.auth).send({ imageIds: [cover] }).expect(200);
      expect(updated.body).toMatchObject({ coverImageId: cover, videoId: reel.videoId });
      expect((await t.http().patch(`/listings/${reel.id}`).set(seller.auth).send({ imageIds: [cover, await image()] })).body.code).toBe('listing_invalid');
    });
  });

  describe('the feed', () => {
    it('shows reels only, newest first, filtered by market', async () => {
      await publish({ title: 'ريل قديم للتجربة' });
      await publish({ title: 'ريل مستعمل للتجربة', market: 'used', condition: 'good' });
      await t.http().post('/listings').set(seller.auth).send({ categoryId, market: 'new', title: 'إعلان بالصور فقط', description: 'إعلان عادي بدون فيديو للتجربة.', price: '10', city: 'عمّان', imageIds: [await image()] }).expect(201);

      const all = await feed();
      expect(all.items.map((r: { title: string }) => r.title)).toEqual(['ريل مستعمل للتجربة', 'ريل قديم للتجربة']);
      expect((await feed({ market: 'used' })).items.map((r: { title: string }) => r.title)).toEqual(['ريل مستعمل للتجربة']);
      expect((await feed({ market: 'new' })).total).toBe(1);
      await t.http().get('/reels').query({ market: 'old' }).expect(400);
    });

    it('drops reels that are hidden, sold out, or from a suspended seller', async () => {
      const { body: a } = await publish({ title: 'ريل أول للتجربة' });
      const { body: b } = await publish({ title: 'ريل ثاني للتجربة' });
      await t.http().post(`/admin/listings/${a.id}/hide`).set(admin.auth).send({ reason: 'فيديو مش واضح' }).expect(200);
      expect((await feed()).items.map((r: { id: string }) => r.id)).toEqual([b.id]);
      await t.prisma.listing.update({ where: { id: b.id }, data: { quantity: 0 } });
      expect((await feed()).total).toBe(0);
      await t.prisma.listing.update({ where: { id: b.id }, data: { quantity: 1 } });
      await t.prisma.user.update({ where: { id: seller.id }, data: { sellerStatus: 'suspended' } });
      expect((await feed()).total).toBe(0);
    });

    it('lets a buyer like a reel like any listing', async () => {
      const { body: reel } = await publish();
      await t.http().put(`/favorites/${reel.id}`).set(buyer.auth).expect(204);
      expect((await t.http().get('/favorites').set(buyer.auth).expect(200)).body[0]).toMatchObject({ id: reel.id, listingType: 'reel' });
    });
  });
});
