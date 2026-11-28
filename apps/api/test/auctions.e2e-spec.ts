import type { AddressInfo } from 'node:net';
import WebSocket from 'ws';
import { attachAuctionSocket } from '../src/auctions/auction-socket';
import { AuctionsService } from '../src/auctions/auctions.service';
import { OrdersService } from '../src/orders/orders.service';
import { createTestApp, type TestApp } from './helpers';

const PNG = (seed: number) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, seed)]);
type Actor = Awaited<ReturnType<TestApp['user']>>;

const PICKUP = { lat: 31.9539, lng: 35.9106 };
const HOME = { label: 'البيت', governorate: 'amman', city: 'عمّان', details: 'شارع المدينة المنورة، بناية 5', phone: '0790000099', lat: 32.0439, lng: 35.9106 };
const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

describe('Auctions', () => {
  let t: TestApp;
  let auctions: AuctionsService;
  let admin: Actor;
  let seller: Actor;
  let sara: Actor;
  let omar: Actor;
  let lina: Actor;
  let categoryId: string;
  let seed = 1;

  beforeAll(async () => {
    t = await createTestApp();
    auctions = t.app.get(AuctionsService);
  });
  afterAll(async () => {
    await t.app.close();
  });

  const buyerWithAddress = async (phone: string, name: string) => {
    const actor = await t.user(phone);
    // Enough balance to pay entry fees from the wallet.
    await t.prisma.user.update({ where: { id: actor.id }, data: { name, walletBalance: 100 } });
    const addressId = (await t.http().post('/addresses').set(actor.auth).send(HOME).expect(201)).body.id as string;
    return Object.assign(actor, { addressId });
  };
  let addr: Record<string, string>;

  beforeEach(async () => {
    await t.resetDb();
    admin = await t.user('+962790000001', 'admin');
    seller = await t.user('+962790000120');
    await t.prisma.user.update({ where: { id: seller.id }, data: { role: 'seller', sellerStatus: 'approved', businessName: 'متجر النور' } });
    const doc = await t.prisma.upload.create({ data: { ownerId: seller.id, purpose: 'seller_document', storageKey: `k${seed++}`, mimeType: 'image/png', sizeBytes: 1 } });
    await t.prisma.sellerApplication.create({
      data: { userId: seller.id, businessName: 'متجر النور', contactPhone: '0790000120', governorate: 'amman', city: 'عمّان', address: 'شارع الجامعة 12', activityType: 'عام', idDocumentId: doc.id, pickupLat: PICKUP.lat, pickupLng: PICKUP.lng, pickupAddress: 'مقابل البوابة', status: 'approved' },
    });
    const s = await buyerWithAddress('+962790000121', 'سارة');
    const o = await buyerWithAddress('+962790000122', 'عمر');
    const l = await buyerWithAddress('+962790000123', 'لينا');
    [sara, omar, lina] = [s, o, l];
    addr = { [s.id]: s.addressId, [o.id]: o.addressId, [l.id]: l.addressId };
    categoryId = (await t.http().post('/admin/categories').set(admin.auth).send({ slug: 'electronics', nameAr: 'إلكترونيات', nameEn: 'Electronics' }).expect(201)).body.id;
  });

  const image = async (who: Actor = seller) =>
    (await t.http().post('/uploads').query({ purpose: 'listing_image' }).set(who.auth).attach('file', PNG(seed++), 'p.png').expect(201)).body.id as string;
  const input = async (auction: object = {}, over: object = {}) => ({
    listingType: 'auction', categoryId, market: 'used', condition: 'good', title: 'ساعة يد قديمة نادرة', description: 'ساعة ميكانيكية من السبعينات بحالة جيدة.',
    price: '1', city: 'عمّان', imageIds: [await image()],
    auction: { startPrice: '50', minIncrement: '5', durationDays: 3, ...auction }, ...over,
  });
  const publish = async (auction: object = {}, over: object = {}) => t.http().post('/listings').set(seller.auth).send(await input(auction, over));
  /** A live auction; returns the auction id and its listing id. */
  const open = async (auction: object = {}) => {
    const res = await publish(auction);
    expect(res.status).toBe(201);
    return { id: res.body.auction.id as string, listingId: res.body.id as string };
  };
  const join = (who: Actor, id: string, method = 'wallet') => t.http().post(`/auctions/${id}/join`).set(who.auth).send({ method });
  const rawBid = (who: Actor, id: string, amount: string | number) => t.http().post(`/auctions/${id}/bids`).set(who.auth).send({ amount });
  /** Enters the auction (from the wallet) if needed, then bids. */
  const bid = (who: Actor, id: string, amount: string | number) => ({
    then: (resolve: (r: Awaited<ReturnType<typeof rawBid>>) => unknown, reject: (e: unknown) => unknown) => join(who, id).then(() => rawBid(who, id, amount)).then(resolve, reject),
    expect: async (status: number) => {
      await join(who, id);
      return rawBid(who, id, amount).expect(status);
    },
  });
  const balance = async (who: Actor) => (await t.prisma.user.findUniqueOrThrow({ where: { id: who.id } })).walletBalance.toFixed(3);
  const entry = (who: Actor, id: string) => t.prisma.auctionEntry.findUnique({ where: { auctionId_userId: { auctionId: id, userId: who.id } } });
  const detail = async (id: string, who?: Actor) => (await t.http().get(`/auctions/${id}`).set(who?.auth ?? {}).expect(200)).body;
  const row = (id: string) => t.prisma.auction.findUniqueOrThrow({ where: { id } });
  /** Moves the auction's end into the past and runs the clock. */
  const finish = async (id: string) => {
    await t.prisma.auction.update({ where: { id }, data: { endsAt: new Date(Date.now() - 1000) } });
    await auctions.tick();
  };
  /** Lets the current offer run out and runs the clock. */
  const lapse = async (id: string) => {
    const past = new Date(Date.now() - 1000);
    await t.prisma.auction.update({ where: { id }, data: { offerExpiresAt: past } });
    await t.prisma.order.updateMany({ where: { auctionId: id, status: 'pending_deposit' }, data: { depositDueAt: past } });
    await t.app.get(OrdersService).expireUnpaid();
    await auctions.tick();
  };
  const checkout = (who: Actor, id: string) => t.http().post(`/auctions/${id}/checkout`).set(who.auth).send({ addressId: addr[who.id] });
  const notes = async (who: Actor) => (await t.http().get('/notifications').set(who.auth).expect(200)).body.items as { type: string }[];

  describe('creating', () => {
    it('opens a live auction at the start price, for one item, delivered by be3li', async () => {
      const res = await publish({ buyNowPrice: '200' }, { price: '9999', quantity: 7, deliveryEnabled: false });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ listingType: 'auction', price: '50.000', quantity: 1, deliveryEnabled: true });
      expect(res.body.auction).toMatchObject({ status: 'live', startPrice: '50.000', minIncrement: '5.000', buyNowPrice: '200.000', currentBid: null, bidCount: 0 });
      const length = new Date(res.body.auction.endsAt).getTime() - new Date(res.body.auction.startsAt).getTime();
      expect(length).toBe(3 * DAY);
    });

    it.each([1, 3, 7, 14])('accepts a duration of %d days', async (durationDays) => {
      expect((await publish({ durationDays })).status).toBe(201);
    });

    it('refuses other durations and bad terms', async () => {
      for (const bad of [{ durationDays: 2 }, { durationDays: 30 }, { startPrice: '0' }, { startPrice: '-5' }, { minIncrement: '0' }, { startPrice: 'abc' }, { buyNowPrice: '50' }, { buyNowPrice: '10' }, { startPrice: '1.2345' }]) {
        const res = await publish(bad);
        expect(res.body.code).toBe('auction_invalid');
      }
      const missing = await t.http().post('/listings').set(seller.auth).send({ ...(await input()), auction: undefined });
      expect(missing.body.code).toBe('auction_invalid');
      expect(await t.prisma.listing.count()).toBe(0);
    });

    it('can be scheduled, and opens when its time comes', async () => {
      const startsAt = new Date(Date.now() + 2 * HOUR).toISOString();
      const res = await publish({ startsAt, durationDays: 1 });
      expect(res.body.auction.status).toBe('scheduled');
      const id = res.body.auction.id;
      expect((await bid(sara, id, 50)).body.code).toBe('auction_not_live');
      await auctions.tick(new Date(Date.now() + 3 * HOUR));
      expect((await row(id)).status).toBe('live');
      expect((await publish({ startsAt: new Date(Date.now() + 40 * DAY).toISOString() })).body.code).toBe('auction_invalid');
    });

    it('is for approved sellers only', async () => {
      const res = await t.http().post('/listings').set(sara.auth).send({ ...(await input()), imageIds: [] });
      expect(res.status).toBe(403);
    });

    it('appears in the auctions list and in search as an auction', async () => {
      const a = await open();
      const list = (await t.http().get('/auctions').expect(200)).body;
      expect(list).toHaveLength(1);
      expect(list[0].auction.id).toBe(a.id);
      const found = (await t.http().get('/listings').query({ listingType: 'auction' }).expect(200)).body;
      expect(found.items).toHaveLength(1);
    });
  });

  describe('bidding', () => {
    it('accepts the start price as the first bid, then requires the increment', async () => {
      const a = await open();
      expect((await bid(sara, a.id, '49.999')).body).toMatchObject({ code: 'bid_too_low' });
      const first = await bid(sara, a.id, 50);
      expect(first.status).toBe(200);
      expect(first.body.auction).toMatchObject({ currentBid: '50.000', bidCount: 1 });
      expect(first.body.nextMinimum).toBe('55.000');
      expect(first.body.mine.highest).toBe(true);

      expect((await bid(omar, a.id, 54)).body.code).toBe('bid_too_low');
      expect((await bid(omar, a.id, 50)).body.code).toBe('bid_too_low');
      expect((await bid(omar, a.id, 55)).status).toBe(200);
      expect((await detail(a.id, sara)).mine.highest).toBe(false);
      // The listing's price follows the highest bid.
      expect((await t.http().get(`/listings/${a.listingId}`).expect(200)).body.price).toBe('55.000');
      expect(await t.prisma.bid.count()).toBe(2);
    });

    it('needs a signed-in buyer, and never the seller', async () => {
      const a = await open();
      await t.http().post(`/auctions/${a.id}/bids`).send({ amount: '50' }).expect(401);
      expect((await bid(seller, a.id, 50)).body.code).toBe('own_auction');
      expect((await bid(admin, a.id, 50)).status).toBe(403);
      await t.http().post(`/auctions/${a.id}/bids`).set(sara.auth).send({ amount: 'lots' }).expect(400);
      expect(await t.prisma.bid.count()).toBe(0);
    });

    it('lets only one of two equal bids placed at the same moment through', async () => {
      const a = await open();
      const results = await Promise.all([bid(sara, a.id, 60), bid(omar, a.id, 60), bid(lina, a.id, 60)]);
      expect(results.filter((r) => r.status === 200)).toHaveLength(1);
      expect(results.filter((r) => r.body.code === 'bid_too_low')).toHaveLength(2);
      expect((await row(a.id)).bidCount).toBe(1);
      expect(await t.prisma.bid.count()).toBe(1);
    });

    it('tells the previous highest bidder they were outbid', async () => {
      const a = await open();
      await bid(sara, a.id, 50).expect(200);
      await bid(sara, a.id, 60).expect(200); // raising your own bid outbids nobody
      expect((await notes(sara)).filter((n) => n.type === 'auction_outbid')).toHaveLength(0);
      await bid(omar, a.id, 70).expect(200);
      expect((await notes(sara)).filter((n) => n.type === 'auction_outbid')).toHaveLength(1);
    });

    it('extends the end by two minutes when a bid lands in the last two minutes', async () => {
      const a = await open();
      await bid(sara, a.id, 50).expect(200);
      const before = (await row(a.id)).endsAt.getTime();
      expect(before - Date.now()).toBeGreaterThan(2 * DAY); // an early bid moves nothing

      await t.prisma.auction.update({ where: { id: a.id }, data: { endsAt: new Date(Date.now() + 30 * 1000) } });
      await bid(omar, a.id, 55).expect(200);
      const left = (await row(a.id)).endsAt.getTime() - Date.now();
      expect(left).toBeGreaterThan(110 * 1000);
      expect(left).toBeLessThanOrEqual(120 * 1000);
    });

    it('refuses bids once the time is up', async () => {
      const a = await open();
      await bid(sara, a.id, 50).expect(200);
      await t.prisma.auction.update({ where: { id: a.id }, data: { endsAt: new Date(Date.now() - 1000) } });
      expect((await bid(omar, a.id, 100)).body.code).toBe('auction_not_live');
      expect((await row(a.id)).status).toBe('awaiting_payment');
    });

    it('hides who the other bidders are', async () => {
      const a = await open();
      await bid(sara, a.id, 50).expect(200);
      const seen = await detail(a.id, omar);
      expect(seen.bids).toEqual([expect.objectContaining({ amount: '50.000', bidder: 'س***', mine: false })]);
      expect(JSON.stringify(seen)).not.toContain(sara.id);
      expect((await detail(a.id, sara)).bids[0].mine).toBe(true);
      expect((await detail(a.id)).mine).toMatchObject({ highest: false, offered: false });
    });

    it('cannot be bought through the cart or a normal order', async () => {
      const a = await open();
      const cart = await t.http().put(`/cart/${a.listingId}`).set(sara.auth).send({ quantity: 1 });
      expect(cart.status).toBeGreaterThanOrEqual(400);
      const order = await t.http().post('/orders').set(sara.auth).send({ items: [{ listingId: a.listingId, quantity: 1 }], addressId: addr[sara.id] });
      expect(order.body.code).toBe('order_invalid');
      expect(await t.prisma.order.count()).toBe(0);
    });
  });

  describe('ending', () => {
    it('ends unsold when nobody bid, and tells the seller', async () => {
      const a = await open();
      await finish(a.id);
      expect((await row(a.id)).status).toBe('unsold');
      expect((await notes(seller)).some((n) => n.type === 'auction_unsold')).toBe(true);
      expect((await t.http().get('/auctions').expect(200)).body).toHaveLength(0);
      expect((await t.http().get('/listings').expect(200)).body.items).toHaveLength(0);
    });

    it('offers it to the highest bidder for one hour; nobody pays anything before that', async () => {
      const a = await open();
      await bid(sara, a.id, 50).expect(200);
      await bid(omar, a.id, 80).expect(200);
      expect(t.payments.charges).toHaveLength(0);
      await finish(a.id);
      const ended = await row(a.id);
      expect(ended).toMatchObject({ status: 'awaiting_payment', offeredToId: omar.id });
      expect(ended.offeredAmount!.toFixed(3)).toBe('80.000');
      const window = ended.offerExpiresAt!.getTime() - Date.now();
      expect(window).toBeGreaterThan(59 * MIN);
      expect(window).toBeLessThanOrEqual(HOUR);
      expect((await notes(omar)).some((n) => n.type === 'auction_won')).toBe(true);
      expect((await detail(a.id, omar)).mine).toMatchObject({ offered: true, offeredAmount: '80.000' });
      expect((await detail(a.id, sara)).mine.offered).toBe(false);
      // It left the market, but its own page still opens.
      expect((await t.http().get('/auctions').expect(200)).body).toHaveLength(0);
    });

    it('sells to the winner once they pay the deposit on the winning amount', async () => {
      const a = await open();
      await bid(sara, a.id, 50).expect(200);
      await bid(omar, a.id, 80).expect(200);
      await finish(a.id);

      expect((await checkout(sara, a.id)).body.code).toBe('auction_not_live'); // not the winner
      const order = await checkout(omar, a.id);
      expect(order.status).toBe(200);
      expect(order.body.itemsTotal).toBe('80.000');
      expect(order.body.depositAmount).toBe('8.000'); // 10% of the winning bid
      const offer = (await row(a.id)).offerExpiresAt!;
      expect(new Date(order.body.depositDueAt).getTime()).toBe(offer.getTime());

      await t.http().post(`/orders/${order.body.id}/pay-deposit`).set(omar.auth).send({}).expect(200);
      expect(await row(a.id)).toMatchObject({ status: 'sold', winnerId: omar.id });
      expect(t.payments.charges).toHaveLength(1);
      expect(t.payments.charges[0].amount).toBe('8.000');
      expect((await t.prisma.listing.findUniqueOrThrow({ where: { id: a.listingId } })).quantity).toBe(0);
      // The seller now has an order to prepare.
      const selling = (await t.http().get('/seller/orders').set(seller.auth).expect(200)).body;
      expect(selling).toHaveLength(1);
    });

    it('lets the winner pay the deposit from their wallet', async () => {
      const a = await open();
      await bid(omar, a.id, 100).expect(200);
      await finish(a.id);
      await t.http().post('/wallet/topup').set(omar.auth).send({ amount: 20 }).expect(200);
      const order = (await checkout(omar, a.id)).body;
      await t.http().post(`/orders/${order.id}/pay-deposit`).set(omar.auth).send({ method: 'wallet' }).expect(200);
      expect((await row(a.id)).status).toBe('sold');
      expect((await t.prisma.user.findUniqueOrThrow({ where: { id: omar.id } })).walletBalance.toFixed(3)).toBe('105.000'); // 100 + 20 − 5 entry − 10 deposit
    });

    it('passes the offer to the next bidder when the winner does not pay within the hour', async () => {
      const a = await open();
      await bid(sara, a.id, 50).expect(200);
      await bid(omar, a.id, 60).expect(200);
      await bid(sara, a.id, 70).expect(200);
      await bid(lina, a.id, 90).expect(200);
      await finish(a.id);
      const linaOrder = (await checkout(lina, a.id)).body; // started, never paid

      await lapse(a.id);
      let now = await row(a.id);
      // Sara's best bid (70) beats Omar's (60).
      expect(now).toMatchObject({ status: 'awaiting_payment', offeredToId: sara.id, passedOver: [lina.id] });
      expect(now.offeredAmount!.toFixed(3)).toBe('70.000');
      expect((await t.prisma.order.findUniqueOrThrow({ where: { id: linaOrder.id } })).status).toBe('cancelled');
      // Too late for Lina, by either door.
      expect((await checkout(lina, a.id)).body.code).toBe('auction_not_live');
      expect((await t.http().post(`/orders/${linaOrder.id}/pay-deposit`).set(lina.auth).send({})).body.code).toBe('order_state_invalid');
      expect((await notes(sara)).some((n) => n.type === 'auction_won')).toBe(true);

      await lapse(a.id);
      now = await row(a.id);
      expect(now).toMatchObject({ status: 'awaiting_payment', offeredToId: omar.id });
      expect(now.offeredAmount!.toFixed(3)).toBe('60.000');

      await lapse(a.id);
      expect((await row(a.id)).status).toBe('unsold');
      expect((await notes(seller)).some((n) => n.type === 'auction_unsold')).toBe(true);
      expect(t.payments.charges).toHaveLength(0);
    });

    it('does not sell to a winner who pays after their hour ran out', async () => {
      const a = await open();
      await bid(sara, a.id, 50).expect(200);
      await bid(omar, a.id, 80).expect(200);
      await finish(a.id);
      const order = (await checkout(omar, a.id)).body;
      const past = new Date(Date.now() - 1000);
      await t.prisma.auction.update({ where: { id: a.id }, data: { offerExpiresAt: past } });
      await t.prisma.order.update({ where: { id: order.id }, data: { depositDueAt: past } });
      const late = await t.http().post(`/orders/${order.id}/pay-deposit`).set(omar.auth).send({});
      expect(late.body.code).toBe('order_state_invalid');
      expect(t.payments.charges).toHaveLength(0);
      await auctions.tick();
      expect(await row(a.id)).toMatchObject({ status: 'awaiting_payment', offeredToId: sara.id });
    });

    it('replaces the waiting order when the winner checks out again', async () => {
      const a = await open();
      await bid(omar, a.id, 80).expect(200);
      await finish(a.id);
      const first = (await checkout(omar, a.id)).body;
      const second = (await checkout(omar, a.id)).body;
      expect(second.id).not.toBe(first.id);
      expect(await t.prisma.order.count({ where: { auctionId: a.id, status: 'pending_deposit' } })).toBe(1);
      expect((await detail(a.id, omar)).mine.orderId).toBe(second.id);
    });
  });

  describe('entry fee', () => {
    it('is 10% of the start price and is required before bidding or buying now', async () => {
      const a = await open({ buyNowPrice: '200' });
      expect((await detail(a.id, sara)).entryFee).toBe('5.000');
      expect((await rawBid(sara, a.id, 50)).body.code).toBe('auction_entry_required');
      expect((await t.http().post(`/auctions/${a.id}/buy-now`).set(sara.auth)).body.code).toBe('auction_entry_required');
      expect(await t.prisma.bid.count()).toBe(0);

      const joined = await join(sara, a.id);
      expect(joined.status).toBe(200);
      expect(joined.body.mine.entered).toBe(true);
      expect(await balance(sara)).toBe('95.000');
      await rawBid(sara, a.id, 50).expect(200);
    });

    it('is charged once, by wallet or by card', async () => {
      const a = await open();
      await join(sara, a.id).expect(200);
      await join(sara, a.id).expect(200);
      await Promise.all([join(omar, a.id, 'card'), join(omar, a.id, 'card')]);
      expect(await balance(sara)).toBe('95.000');
      expect(await t.prisma.auctionEntry.count()).toBe(2);
      // Two card attempts at once: one stays charged, any other is returned.
      expect(t.payments.charges.length - t.payments.refunds.length).toBe(1);
      expect(t.payments.charges[0].amount).toBe('5.000');
    });

    it('cannot be paid by the seller, without enough balance, or with a declined card', async () => {
      const a = await open();
      expect((await join(seller, a.id)).body.code).toBe('own_auction');
      await t.prisma.user.update({ where: { id: sara.id }, data: { walletBalance: 2 } });
      expect((await join(sara, a.id)).body.code).toBe('wallet_insufficient');
      t.payments.declineNext = true;
      expect((await join(sara, a.id, 'card')).body.code).toBe('payment_failed');
      expect(await t.prisma.auctionEntry.count()).toBe(0);
      await t.http().post(`/auctions/${a.id}/join`).send({}).expect(401);
    });

    it('comes back to everyone who did not win as soon as the winner pays the deposit', async () => {
      const a = await open();
      await bid(sara, a.id, 50).expect(200);
      await join(lina, a.id, 'card').expect(200); // entered, never bid
      await bid(omar, a.id, 80).expect(200);
      await finish(a.id);
      expect(await balance(sara)).toBe('95.000'); // still held while the winner has their hour
      const order = (await checkout(omar, a.id)).body;
      await t.http().post(`/orders/${order.id}/pay-deposit`).set(omar.auth).send({ method: 'wallet' }).expect(200);
      expect(await balance(sara)).toBe('100.000');
      // Lina paid by card; hers comes back to her wallet too.
      expect(await balance(lina)).toBe('105.000');
      expect(t.payments.refunds).toHaveLength(0);
      expect((await entry(sara, a.id))!.status).toBe('refunded');
      expect((await entry(omar, a.id))!.status).toBe('held'); // the winner's stays until the order ends
    });

    it('is lost by a winner who does not pay within the hour', async () => {
      const a = await open();
      await bid(sara, a.id, 50).expect(200);
      await bid(omar, a.id, 80).expect(200);
      await finish(a.id);
      await lapse(a.id);
      expect((await entry(omar, a.id))!.status).toBe('forfeited');
      expect(await balance(omar)).toBe('95.000');
      expect((await notes(omar)).some((n) => n.type === 'auction_entry_forfeited')).toBe(true);
      // Sara is next; she walks away too, and the auction ends unsold with nothing returned to either.
      await lapse(a.id);
      expect((await row(a.id)).status).toBe('unsold');
      expect(await balance(sara)).toBe('95.000');
    });

    it('comes back when the auction ends without a winner or is cancelled', async () => {
      const a = await open();
      await join(sara, a.id).expect(200);
      await finish(a.id); // nobody bid
      expect((await row(a.id)).status).toBe('unsold');
      expect(await balance(sara)).toBe('100.000');

      const b = await open();
      await bid(omar, b.id, 50).expect(200);
      await t.http().post(`/admin/auctions/${b.id}/cancel`).set(admin.auth).send({ reason: 'مخالف للشروط' }).expect(204);
      expect(await balance(omar)).toBe('100.000');
    });

    it('comes back to the winner once the order is completed', async () => {
      const a = await open();
      await bid(omar, a.id, 80).expect(200);
      await finish(a.id);
      const order = (await checkout(omar, a.id)).body;
      await t.http().post(`/orders/${order.id}/pay-deposit`).set(omar.auth).send({}).expect(200);
      await t.http().post(`/orders/${order.id}/seller-confirm`).set(seller.auth).send({}).expect(200);
      for (const status of ['picked_up', 'out_for_delivery', 'delivered']) await t.http().post(`/admin/orders/${order.id}/advance`).set(admin.auth).send({ status }).expect(200);
      expect(await balance(omar)).toBe('95.000');
      await t.http().post(`/orders/${order.id}/confirm-received`).set(omar.auth).send({}).expect(200);
      expect(await balance(omar)).toBe('100.000');
      expect((await row(a.id)).status).toBe('sold');
    });
  });

  describe('when the winning order is called off', () => {
    /** Sara 50, Lina 60, Omar 80; Omar wins and pays the deposit by card. */
    const soldToOmar = async () => {
      const a = await open();
      await bid(sara, a.id, 50).expect(200);
      await bid(lina, a.id, 60).expect(200);
      await bid(omar, a.id, 80).expect(200);
      await finish(a.id);
      const order = (await checkout(omar, a.id)).body;
      await t.http().post(`/orders/${order.id}/pay-deposit`).set(omar.auth).send({}).expect(200);
      return { ...a, orderId: order.id as string };
    };

    it('goes to the next highest bidder when the winner cancels, and the winner loses the entry fee', async () => {
      const a = await soldToOmar();
      await t.http().post(`/orders/${a.orderId}/cancel`).set(omar.auth).send({ reason: 'غيّرت رأيي بالشراء' }).expect(200);
      expect((await entry(omar, a.id))!.status).toBe('forfeited');
      expect(await balance(omar)).toBe('95.000');
      expect(t.payments.refunds).toEqual([expect.objectContaining({ amount: '8.000' })]); // the deposit itself is returned as for any order

      await auctions.tick();
      const now = await row(a.id);
      expect(now).toMatchObject({ status: 'awaiting_payment', offeredToId: lina.id, winnerId: null });
      expect(now.offeredAmount!.toFixed(3)).toBe('60.000');
      expect((await notes(lina)).some((n) => n.type === 'auction_won')).toBe(true);

      // Lina takes it at her own bid.
      const order = (await checkout(lina, a.id)).body;
      expect(order.itemsTotal).toBe('60.000');
      await t.http().post(`/orders/${order.id}/pay-deposit`).set(lina.auth).send({}).expect(200);
      expect(await row(a.id)).toMatchObject({ status: 'sold', winnerId: lina.id });
      expect((await checkout(omar, a.id)).body.code).toBe('auction_not_live');
    });

    it('returns the winner\'s entry fee when the seller or an admin calls it off, and still moves on', async () => {
      const a = await soldToOmar();
      await t.http().post(`/orders/${a.orderId}/cancel`).set(seller.auth).send({ reason: 'القطعة تضررت بالمخزن' }).expect(200);
      expect((await entry(omar, a.id))!.status).toBe('refunded');
      expect(await balance(omar)).toBe('100.000');
      await auctions.tick();
      expect(await row(a.id)).toMatchObject({ status: 'awaiting_payment', offeredToId: lina.id });

      // Lina lets it pass (no penalty: her fee was already returned), then Sara, then nobody is left.
      await lapse(a.id);
      expect(await row(a.id)).toMatchObject({ offeredToId: sara.id });
      expect(await balance(lina)).toBe('100.000');
      await lapse(a.id);
      expect((await row(a.id)).status).toBe('unsold');
    });
  });

  describe('platform fees on an auction sale', () => {
    const wonAt = async (amount: number, start = '50') => {
      const a = await open({ startPrice: start, minIncrement: '1' });
      await t.prisma.user.update({ where: { id: omar.id }, data: { walletBalance: 5000 } });
      await bid(omar, a.id, amount).expect(200);
      await finish(a.id);
      const order = (await checkout(omar, a.id)).body;
      return { ...a, order, db: await t.prisma.order.findUniqueOrThrow({ where: { id: order.id } }) };
    };

    it.each([
      // winning price, buyer fee, seller percent, seller commission
      [80, '1.000', 5, '4.000'],
      [99, '1.000', 5, '4.950'],
      [100, '2.500', 5, '5.000'],
      [499, '12.475', 5, '24.950'],
      [500, '10.000', 3.5, '17.500'],
      [1200, '24.000', 3.5, '42.000'],
    ])('at %d: buyer pays %s, seller pays %d%% (%s)', async (price, buyerFee, percent, commission) => {
      const { order, db } = await wonAt(price);
      expect(order.buyerFee).toBe(buyerFee);
      expect(db.commissionPercent.toNumber()).toBe(percent);
      expect(db.commissionAmount.toFixed(3)).toBe(commission);
      // The buyer's fee rides on the remaining amount; the deposit stays 10% of the price.
      expect(order.depositAmount).toBe((price / 10).toFixed(3));
      expect(Number(order.remainingAmount)).toBeCloseTo(price - price / 10 + Number(order.deliveryFee) + Number(buyerFee), 3);
      expect(db.sellerPayout.toFixed(3)).toBe((price - Number(commission)).toFixed(3));
    });

    it('shows the buyer fee on the auction page and follows the admin settings', async () => {
      const a = await open({ startPrice: '200', minIncrement: '10' });
      expect(await detail(a.id)).toMatchObject({ buyerFee: '5.000', entryFee: '20.000', entryPercent: 10 });
      await t.http().patch('/admin/settings').set(admin.auth).send({ auctionEntryPercent: 5, auctionBuyerPercentMid: 3, auctionSellerPercentLow: 6 }).expect(200);
      expect(await detail(a.id)).toMatchObject({ buyerFee: '6.000', entryFee: '10.000', entryPercent: 5 });
      await join(sara, a.id).expect(200);
      expect(await balance(sara)).toBe('90.000');
      await t.http().patch('/admin/settings').set(admin.auth).send({ auctionEntryPercent: 0 }).expect(400);
    });

    it('does not touch ordinary orders', async () => {
      const imageId = await image();
      const listing = (await t.http().post('/listings').set(seller.auth).send({ categoryId, market: 'new', title: 'سماعات لاسلكية أصلية', description: 'سماعات بلوتوث جديدة مع كفالة سنة.', price: '700', city: 'عمّان', imageIds: [imageId] }).expect(201)).body;
      const order = (await t.http().post('/orders').set(sara.auth).send({ items: [{ listingId: listing.id, quantity: 1 }], addressId: addr[sara.id] }).expect(201)).body[0];
      expect(order.buyerFee).toBe('0.000');
      expect((await t.prisma.order.findUniqueOrThrow({ where: { id: order.id } })).commissionPercent.toNumber()).toBe(0);
    });
  });

  describe('buy now', () => {
    it('ends the auction at once at the buy-now price', async () => {
      const a = await open({ buyNowPrice: '200' });
      await bid(sara, a.id, 50).expect(200);
      await join(omar, a.id).expect(200);
      const res = await t.http().post(`/auctions/${a.id}/buy-now`).set(omar.auth).expect(200);
      expect(res.body.auction.status).toBe('awaiting_payment');
      expect(res.body.mine).toMatchObject({ offered: true, offeredAmount: '200.000' });
      expect((await bid(sara, a.id, 300)).body.code).toBe('auction_not_live');
      const order = (await checkout(omar, a.id)).body;
      expect(order.itemsTotal).toBe('200.000');
    });

    it('is not on offer without a buy-now price, to the seller, or once bidding passed it', async () => {
      const plain = await open();
      await join(omar, plain.id).expect(200);
      expect((await t.http().post(`/auctions/${plain.id}/buy-now`).set(omar.auth)).body.code).toBe('auction_invalid');
      const a = await open({ buyNowPrice: '100' });
      expect((await t.http().post(`/auctions/${a.id}/buy-now`).set(seller.auth)).body.code).toBe('own_auction');
      await bid(sara, a.id, 120).expect(200);
      await join(omar, a.id).expect(200);
      expect((await t.http().post(`/auctions/${a.id}/buy-now`).set(omar.auth)).body.code).toBe('auction_invalid');
      expect((await row(a.id)).status).toBe('live');
    });
  });

  describe('changing and cancelling', () => {
    it('lets the seller edit or remove it before the first bid, but never change the price', async () => {
      const a = await open();
      const edited = await t.http().patch(`/listings/${a.listingId}`).set(seller.auth).send({ title: 'ساعة يد قديمة نادرة جداً', price: '1' });
      expect(edited.status).toBe(200);
      expect(edited.body.price).toBe('50.000');
      await t.http().delete(`/listings/${a.listingId}`).set(seller.auth).expect(204);
      expect((await row(a.id)).status).toBe('cancelled');
    });

    it('locks the auction for the seller after the first bid', async () => {
      const a = await open();
      await bid(sara, a.id, 50).expect(200);
      expect((await t.http().patch(`/listings/${a.listingId}`).set(seller.auth).send({ title: 'عنوان جديد للمزاد' })).body.code).toBe('auction_has_bids');
      expect((await t.http().delete(`/listings/${a.listingId}`).set(seller.auth)).body.code).toBe('auction_has_bids');
      expect((await row(a.id)).status).toBe('live');
    });

    it('lets an admin cancel it at any point, and nobody else', async () => {
      const a = await open();
      await bid(sara, a.id, 50).expect(200);
      await finish(a.id);
      const order = (await checkout(sara, a.id)).body;
      await t.http().post(`/admin/auctions/${a.id}/cancel`).set(seller.auth).send({ reason: 'مخالف للشروط' }).expect(403);
      await t.http().post(`/admin/auctions/${a.id}/cancel`).set(admin.auth).send({ reason: 'مخالف للشروط' }).expect(204);
      expect((await row(a.id)).status).toBe('cancelled');
      expect((await t.prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('cancelled');
      expect((await t.http().post(`/orders/${order.id}/pay-deposit`).set(sara.auth).send({})).status).toBe(409);
      expect((await notes(seller)).some((n) => n.type === 'listing_hidden')).toBe(true);
      expect((await t.http().post(`/admin/auctions/${a.id}/cancel`).set(admin.auth).send({ reason: 'مخالف للشروط' })).body.code).toBe('auction_not_live');
    });
  });

  describe('live updates', () => {
    it('pushes the new state to everyone watching, without naming the bidder', async () => {
      const a = await open();
      await t.app.listen(0);
      const sockets = attachAuctionSocket(t.app);
      const port = (t.app.getHttpServer().address() as AddressInfo).port;
      const messages: { auction: { currentBid: string | null; bidCount: number }; lastBid: { bidder: string } | null; nextMinimum: string }[] = [];
      const socket = new WebSocket(`ws://127.0.0.1:${port}/ws?auction=${a.id}`);
      socket.on('message', (data) => messages.push(JSON.parse(String(data))));
      const until = async (count: number) => {
        for (let i = 0; i < 100 && messages.length < count; i++) await new Promise((r) => setTimeout(r, 20));
        expect(messages.length).toBeGreaterThanOrEqual(count);
      };
      try {
        await until(1); // the state on connecting
        expect(messages[0].auction).toMatchObject({ currentBid: null, bidCount: 0 });
        await join(sara, a.id).expect(200);
        await t.http().post(`/auctions/${a.id}/bids`).set(sara.auth).send({ amount: '50' }).expect(200);
        await until(2);
        expect(messages[1]).toMatchObject({ type: 'auction', nextMinimum: '55.000', auction: { currentBid: '50.000', bidCount: 1 }, lastBid: { bidder: 'س***' } });
        expect(JSON.stringify(messages[1])).not.toContain(sara.id);

        const bad = new WebSocket(`ws://127.0.0.1:${port}/ws?auction=nope`);
        const code = await new Promise((resolve) => bad.on('close', resolve));
        expect(code).toBe(1008);
      } finally {
        socket.close();
        sockets.close();
      }
    });
  });
});
