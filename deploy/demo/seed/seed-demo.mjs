#!/usr/bin/env node
/**
 * Fills an EMPTY database with demo data through the public API: sellers,
 * listings (new, used, auctions, real estate, reels), banners, bids, a chat,
 * orders in every state, a courier with tasks, and ratings.
 *
 * In the demo deployment it runs by itself (see reset.mjs): the API is in demo
 * mode, so every account signs in with DEMO_OTP_CODE, and DEMO_SEED_KEY lets
 * this job set what the shared demo admin may not.
 *
 * For local development it also works against an API with OTP_DEV_ECHO=true:
 *   node deploy/demo/seed/seed-demo.mjs
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const API = process.env.API_URL ?? 'http://localhost:4000';
const ADMIN_PHONE = process.env.ADMIN_PHONE ?? '+962790000001';
const DEMO_CODE = process.env.DEMO_OTP_CODE;
const SEED_KEY = process.env.DEMO_SEED_KEY;
const seedHeader = SEED_KEY ? { 'X-Demo-Seed': SEED_KEY } : {};
/** The accounts the demo hands out. */
export const BUYER_PHONE = '+962790000033';
export const SELLER_PHONE = '+962790000201';
export const COURIER_PHONE = '+962791112201';
const IMAGES = join(dirname(fileURLToPath(import.meta.url)), 'demo-images');
const VIDEOS = join(dirname(fileURLToPath(import.meta.url)), 'demo-videos');

async function call(method, path, body, token) {
  const res = await fetch(API + path, {
    method,
    headers: { ...seedHeader, ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${data?.code ?? ''} ${data?.message ?? ''}`);
  return data;
}

async function signIn(phone, app = 'mobile', name) {
  const otp = await call('POST', '/auth/otp/request', { phone });
  const code = DEMO_CODE ?? otp.devCode;
  if (!code) throw new Error('This script needs an API in demo mode (DEMO_OTP_CODE) or with OTP_DEV_ECHO=true.');
  const session = await call('POST', '/auth/otp/verify', { phone, code, app });
  if (name) await call('PATCH', '/me', { name }, session.accessToken);
  return { token: session.accessToken, id: session.user.id, user: session.user };
}

async function upload(file, purpose, token, type = 'image/jpeg') {
  const form = new FormData();
  form.append('file', new Blob([readFileSync(join(type === 'video/mp4' ? VIDEOS : IMAGES, file))], { type }), file);
  const res = await fetch(`${API}/uploads?purpose=${purpose}`, { method: 'POST', headers: { ...seedHeader, Authorization: `Bearer ${token}` }, body: form });
  const data = await res.json();
  if (!res.ok) throw new Error(`upload ${file} → ${res.status} ${data.code}`);
  return data.id;
}

// Pickup points of the demo shops.
const PLACES = {
  amman: { governorate: 'amman', city: 'عمّان', lat: 31.9539, lng: 35.9106 },
  irbid: { governorate: 'irbid', city: 'إربد', lat: 32.5556, lng: 35.85 },
  zarqa: { governorate: 'zarqa', city: 'الزرقاء', lat: 32.0728, lng: 36.088 },
};

const SELLERS = [
  { key: 'tech', phone: '+962790000201', name: 'خالد', shop: 'تك زون للإلكترونيات', activity: 'إلكترونيات وموبايلات', place: 'amman' },
  { key: 'home', phone: '+962790000202', name: 'أبو خالد', shop: 'بيت الأثاث', activity: 'أثاث وأجهزة منزلية', place: 'amman' },
  { key: 'style', phone: '+962790000203', name: 'ريم', shop: 'بوتيك لمسة', activity: 'أزياء وعناية', place: 'irbid' },
  { key: 'used', phone: '+962790000204', name: 'محمود', shop: 'سوق المستعمل', activity: 'مستعمل متنوع', place: 'zarqa' },
  { key: 'estate', phone: '+962790000205', name: 'سامر', shop: 'دار الأردن العقارية', activity: 'عقارات', place: 'amman' },
];

// [image, seller, main category, sub category, market, title, description, price, extra]
const LISTINGS = [
  ['01-headphones', 'tech', 'electronics', 'tv-audio', 'new', 'سماعات لاسلكية عازلة للضجيج', 'سماعات بلوتوث فوق الأذن، عزل ضجيج فعّال وبطارية تدوم 30 ساعة. كفالة سنة.', 45, { attributes: { brand: 'SoundMax' }, quantity: 12 }],
  ['02-smartphone', 'tech', 'mobiles', 'mobile-phones', 'new', 'موبايل حديث 256 جيجا', 'موبايل جديد بالكرتونة، شاشة 6.7 إنش، كاميرا ثلاثية، ذاكرة 256 جيجا. كفالة وكيل.', 389, { attributes: { brand: 'Nova', model: 'X12', storage: '256' }, quantity: 6 }],
  ['03-laptop', 'tech', 'electronics', 'computers', 'new', 'لابتوب نحيف 14 إنش', 'لابتوب خفيف للدراسة والشغل، معالج حديث، رام 16 جيجا، SSD 512 جيجا.', 520, { attributes: { brand: 'Aero' }, quantity: 4 }],
  ['04-smartwatch', 'tech', 'electronics', 'tv-audio', 'new', 'ساعة ذكية رياضية', 'ساعة ذكية بتقيس النبض والنوم والخطوات، مقاومة للماء، بطارية أسبوع.', 59, { attributes: { brand: 'FitPro' }, quantity: 15 }],
  ['05-coffee-machine', 'home', 'home-appliances', 'small-appliances', 'new', 'ماكينة قهوة إسبريسو منزلية', 'ماكينة إسبريسو 15 بار مع بخار للحليب، سهلة التنظيف. مناسبة للبيت والمكتب.', 135, { quantity: 5 }],
  ['06-air-fryer', 'home', 'home-appliances', 'small-appliances', 'new', 'قلاية هوائية 5.5 لتر', 'قلاية بدون زيت بسعة عائلية، 8 برامج جاهزة، سلة قابلة للغسل.', 68, { quantity: 9 }],
  ['07-sofa', 'home', 'furniture', 'living-room', 'new', 'كنبة ثلاثية مودرن رمادي', 'كنبة ثلاث مقاعد بقماش مقاوم للبقع وإسفنج عالي الكثافة. التوصيل والتركيب مع بيعلي.', 320, { quantity: 3 }],
  ['08-dining-table', 'home', 'furniture', 'living-room', 'new', 'طاولة سفرة خشب مع 4 كراسي', 'طاولة سفرة خشب زان طبيعي مع أربع كراسي مريحة. مقاس 120×80.', 275, { quantity: 2 }],
  ['09-office-chair', 'home', 'furniture', 'office-furniture', 'new', 'كرسي مكتب مريح للظهر', 'كرسي مكتب بدعم قطني ومسند رأس، ارتفاع قابل للتعديل. مثالي للشغل الطويل.', 95, { quantity: 8 }],
  ['20-desk-lamp', 'home', 'furniture', 'home-decor', 'new', 'مصباح مكتب قابل للتعديل', 'مصباح مكتب معدني بذراع متحركة وإضاءة دافئة. أنيق وعملي.', 22, { quantity: 20 }],
  ['10-mens-jacket', 'style', 'fashion', 'men-fashion', 'new', 'جاكيت جلد رجالي بني', 'جاكيت جلد طبيعي بقصّة كلاسيكية، مبطّن ودافي. المقاسات من M إلى XL.', 85, { attributes: { size: 'L' }, quantity: 7 }],
  ['11-womens-handbag', 'style', 'fashion', 'shoes-bags', 'new', 'شنطة يد نسائية بيج', 'شنطة يد جلد بتصميم راقي، جيوب داخلية وحزام كتف قابل للفك.', 48, { quantity: 10 }],
  ['12-sneakers', 'style', 'fashion', 'shoes-bags', 'new', 'حذاء رياضي أبيض', 'سنيكرز أبيض مريح للاستعمال اليومي، نعل خفيف. المقاسات من 39 إلى 45.', 35, { attributes: { size: '42' }, quantity: 14 }],
  ['19-backpack', 'style', 'fashion', 'shoes-bags', 'new', 'حقيبة ظهر للسفر واللابتوب', 'حقيبة ظهر مقاومة للماء مع جيب لابتوب 15.6 ومنفذ شحن USB.', 29, { quantity: 18 }],
  ['15-perfume', 'style', 'beauty', 'perfumes', 'new', 'عطر شرقي فاخر 100 مل', 'عطر بنفحات العود والعنبر، ثبات عالي طول اليوم. عبوة 100 مل.', 42, { quantity: 16 }],
  ['16-skincare-set', 'style', 'beauty', 'personal-care', 'new', 'مجموعة عناية بالبشرة 3 قطع', 'غسول + سيروم + كريم مرطب. مناسبة لكل أنواع البشرة.', 33, { quantity: 11 }],
  ['13-kids-bicycle', 'home', 'kids', 'toys', 'new', 'دراجة أطفال مع عجلات مساعدة', 'دراجة للأعمار 3–6 سنوات مع سلة وعجلات مساعدة قابلة للفك.', 55, { quantity: 6 }],
  ['14-toy-set', 'home', 'kids', 'toys', 'new', 'مكعبات خشبية تعليمية', 'مجموعة مكعبات خشب ملوّنة آمنة للأطفال، 50 قطعة.', 18, { quantity: 25 }],
  ['17-football', 'tech', 'sports', 'fitness', 'new', 'كرة قدم مقاس 5', 'كرة قدم للملاعب العشبية والترابية، خياطة متينة.', 12, { quantity: 30 }],
  ['18-camping-tent', 'tech', 'sports', 'camping', 'new', 'خيمة رحلات 4 أشخاص', 'خيمة سهلة النصب مقاومة للمطر، مع حقيبة حمل. مثالية للرحلات.', 78, { quantity: 5 }],

  ['21-used-phone', 'used', 'mobiles', 'mobile-phones', 'used', 'موبايل مستعمل بحالة جيدة', 'موبايل مستعمل سنة، خدوش خفيفة على الشاشة، البطارية ممتازة. مع الشاحن.', 95, { condition: 'good', attributes: { brand: 'Nova', storage: '128' } }],
  ['22-used-laptop', 'used', 'electronics', 'computers', 'used', 'لابتوب مستعمل للدراسة', 'لابتوب شغّال تمام، رام 8 جيجا وهارد SSD. فيه آثار استعمال على الكيبورد.', 140, { condition: 'good' }],
  ['23-used-fridge', 'used', 'home-appliances', 'large-appliances', 'used', 'ثلاجة بابين مستعملة نظيفة', 'ثلاجة 16 قدم نوفروست، تبريد ممتاز، نظيفة جداً. سبب البيع السفر.', 165, { condition: 'very_good' }],
  ['24-used-washing-machine', 'used', 'home-appliances', 'large-appliances', 'used', 'غسالة أوتوماتيك 7 كيلو', 'غسالة تعبئة أمامية 7 كيلو، شغّالة بدون أعطال، استعمال 3 سنين.', 120, { condition: 'good' }],
  ['25-used-wardrobe', 'used', 'furniture', 'bedroom', 'used', 'خزانة خشب بابين', 'خزانة خشب صلب بابين مع درجين، بحالة ممتازة.', 110, { condition: 'excellent' }],
  ['26-used-car', 'used', 'vehicles', 'cars', 'used', 'سيارة سيدان 2015 فحص كامل', 'سيارة بحالة الوكالة، فحص كامل، ماشية 120 ألف، مرخصة سنة. صيانة دورية بالوكالة.', 8900, { condition: 'very_good', deliveryEnabled: false, attributes: { make: 'Toyota', model: 'Corolla', year: '2015', mileage: '120000' } }],
  ['27-used-motorbike', 'used', 'vehicles', 'motorcycles', 'used', 'سكوتر 150 سي سي', 'سكوتر اقتصادي بالبنزين، مرخص، جنط وكوشوك جداد.', 950, { condition: 'good', deliveryEnabled: false, attributes: { make: 'Yamaha', model: 'NMAX', year: '2020' } }],
  ['28-used-guitar', 'used', 'sports', 'musical-instruments', 'used', 'جيتار أكوستيك مع شنطة', 'جيتار أكوستيك بصوت دافي، استعمال خفيف، مع الشنطة ومجموعة أوتار.', 65, { condition: 'very_good' }],
];

// Reels: a short video with the product photo as its cover. [image/video name, seller, main, sub, title, description, price]
const REELS = [
  ['12-sneakers', 'style', 'fashion', 'shoes-bags', 'سنيكرز أبيض — وصل حديثاً', 'شوف التفاصيل عن قرب: جلد ناعم ونعل خفيف ومريح طول اليوم.', 35],
  ['11-womens-handbag', 'style', 'fashion', 'shoes-bags', 'شنطة اليد الأكثر طلباً', 'تصميم راقي بيمشي مع كل إطلالة. الكمية محدودة.', 48],
  ['05-coffee-machine', 'home', 'home-appliances', 'small-appliances', 'قهوتك بالبيت مثل الكافيه', 'إسبريسو بكبسة زر مع رغوة حليب. شوف كيف بتشتغل.', 135],
  ['13-kids-bicycle', 'home', 'kids', 'toys', 'أحلى هدية للأطفال', 'دراجة آمنة بعجلات مساعدة وألوان بتفرّح.', 55],
];

// [image, seller, main, sub, title, description, start price, increment, buy-now, days, condition]
const AUCTIONS = [
  ['29-auction-vintage-watch', 'used', 'fashion', 'watches-jewelry', 'ساعة يد ميكانيكية من الستينات', 'ساعة ميكانيكية نادرة بحالة ممتازة، ماكينة أصلية وسير جلد جديد.', 80, 5, 400, 3, 'very_good'],
  ['30-auction-antique-radio', 'used', 'electronics', 'tv-audio', 'راديو خشب أنتيك شغّال', 'راديو قديم من الخمسينات بهيكل خشب، شغّال وصوته نقي. قطعة ديكور مميزة.', 45, 5, null, 7, 'good'],
  ['31-auction-rare-coins', 'used', 'other', null, 'مجموعة عملات قديمة نادرة', 'مجموعة 9 عملات معدنية قديمة بحالة جيدة، للهواة وجامعي العملات.', 120, 10, 900, 3, 'good'],
  ['32-auction-classic-camera', 'used', 'electronics', 'cameras', 'كاميرا فيلم كلاسيكية', 'كاميرا فيلم 35 ملم بعدسة أصلية، شغّالة ومجرّبة. مع الجراب الجلد.', 60, 5, 350, 3, 'very_good'],
];

// [image, sub, title, description, price, attributes]
const PROPERTIES = [
  ['33-apartment-living-room', 'apartments', 'شقة 150 م² للبيع — خلدا', 'شقة طابق ثاني، 3 غرف نوم (ماستر)، صالون وسفرة، بلكونة مطلّة، تشطيب سوبر ديلوكس.', 98000, { offer: 'sale', area: '150', rooms: '3', bathrooms: '2', floor: '2' }],
  ['34-apartment-building', 'apartments', 'شقة للإيجار قرب الجامعة', 'شقة 110 م² مفروشة جزئياً، قريبة من الخدمات والمواصلات. الإيجار شهري.', 350, { offer: 'rent', area: '110', rooms: '2', bathrooms: '2', floor: '1' }],
  ['35-villa', 'houses', 'فيلا مستقلة طابقين مع حديقة', 'فيلا 420 م² على أرض 600 م²، 5 غرف نوم، حديقة وكراج لسيارتين. منطقة هادية.', 285000, { offer: 'sale', area: '420', rooms: '5', bathrooms: '4' }],
  ['36-land', 'land', 'أرض سكنية 750 م² بإطلالة', 'قطعة أرض مستوية على شارعين، كل الخدمات واصلة. مناسبة لبناء فيلا.', 62000, { offer: 'sale', area: '750' }],
];

async function main() {
  const admin = await signIn(ADMIN_PHONE, 'admin');
  const categories = await call('GET', '/categories');
  const category = (main, sub) => {
    const parent = categories.find((c) => c.slug === main);
    if (!parent) throw new Error(`No category ${main}`);
    return (sub ? parent.children.find((c) => c.slug === sub) : (parent.children[0] ?? parent)).id;
  };

  // ---- payments by CliQ, wallets with balance ----
  await call('PATCH', '/admin/settings', { cliqAlias: 'BE3LI', cliqName: 'شركة بيعلي للتجارة الإلكترونية' }, admin.token);
  const credit = (userId, amount) => call('POST', `/admin/users/${userId}/wallet`, { amount, reason: 'رصيد تجريبي' }, admin.token);

  // ---- sellers: apply, then the admin approves ----
  const sellers = {};
  for (const s of SELLERS) {
    const actor = await signIn(s.phone, 'mobile', s.name);
    if (actor.user.sellerStatus !== 'approved') {
      const place = PLACES[s.place];
      const idDocumentId = await upload('34-apartment-building.jpg', 'seller_document', actor.token);
      const application = await call('POST', '/seller/application', { businessName: s.shop, contactPhone: s.phone, governorate: place.governorate, city: place.city, address: 'الشارع الرئيسي، بناية 12', activityType: s.activity, idDocumentId, pickupLat: place.lat, pickupLng: place.lng, pickupAddress: 'مقابل الدوار، الطابق الأرضي' }, actor.token);
      await call('POST', `/admin/seller-applications/${application.id}/approve`, null, admin.token);
    }
    sellers[s.key] = { ...actor, place: PLACES[s.place] };
    console.log('seller ready:', s.shop);
  }

  // ---- listings ----
  const created = {};
  for (const [image, seller, main, sub, market, title, description, price, extra] of LISTINGS) {
    const s = sellers[seller];
    const imageId = await upload(`${image}.jpg`, 'listing_image', s.token);
    created[image] = await call('POST', '/listings', { categoryId: category(main, sub), market, title, description, price: String(price), city: s.place.city, imageIds: [imageId], ...extra }, s.token);
  }
  console.log('listings:', Object.keys(created).length);

  // ---- reels ----
  for (const [name, seller, main, sub, title, description, price] of REELS) {
    const s = sellers[seller];
    // A reel's cover is vertical, like the video.
    const imageId = await upload(`${name}-reel-cover.jpg`, 'listing_image', s.token);
    const videoId = await upload(`${name}.mp4`, 'listing_video', s.token, 'video/mp4');
    await call('POST', '/listings', { listingType: 'reel', categoryId: category(main, sub), market: 'new', title, description, price: String(price), city: s.place.city, quantity: 10, imageIds: [imageId], videoId }, s.token);
  }
  console.log('reels:', REELS.length);

  // ---- real estate: a subscription first ----
  const plans = await call('GET', '/subscription-plans');
  await credit(sellers.estate.id, 40);
  await call('POST', '/subscription', { planId: plans[1].id, method: 'wallet', autoRenew: true }, sellers.estate.token);
  for (const [image, sub, title, description, price, attributes] of PROPERTIES) {
    const imageId = await upload(`${image}.jpg`, 'listing_image', sellers.estate.token);
    created[image] = await call('POST', '/listings', { categoryId: category('real-estate', sub), market: 'new', title, description, price: String(price), city: 'عمّان', imageIds: [imageId], attributes }, sellers.estate.token);
  }
  console.log('properties:', PROPERTIES.length);

  // ---- auctions ----
  const auctions = [];
  for (const [image, seller, main, sub, title, description, startPrice, minIncrement, buyNowPrice, durationDays, condition] of AUCTIONS) {
    const s = sellers[seller];
    const imageId = await upload(`${image}.jpg`, 'listing_image', s.token);
    const listing = await call('POST', '/listings', { listingType: 'auction', categoryId: category(main, sub), market: 'used', condition, title, description, price: '1', city: s.place.city, imageIds: [imageId], auction: { startPrice: String(startPrice), minIncrement: String(minIncrement), ...(buyNowPrice ? { buyNowPrice: String(buyNowPrice) } : {}), durationDays } }, s.token);
    auctions.push({ id: listing.auction.id, startPrice, minIncrement });
  }
  console.log('auctions:', auctions.length);

  // ---- buyers: wallets, bids, an order, a chat, a rating ----
  const buyers = [];
  for (const [phone, name] of [['+962790000033', 'سارة'], ['+962790000044', 'عمر'], ['+962790000206', 'لينا']]) {
    const buyer = await signIn(phone, 'mobile', name);
    await credit(buyer.id, 500);
    buyers.push(buyer);
  }
  const [sara, omar, lina] = buyers;

  // Bids on the first three auctions, so they look alive.
  const rounds = [[sara, omar, sara, lina], [omar, lina], [lina, sara, omar]];
  for (const [index, bidders] of rounds.entries()) {
    const auction = auctions[index];
    let amount = auction.startPrice;
    for (const bidder of bidders) {
      await call('POST', `/auctions/${auction.id}/join`, { method: 'wallet' }, bidder.token);
      await call('POST', `/auctions/${auction.id}/bids`, { amount: String(amount) }, bidder.token);
      amount += auction.minIncrement * 2;
    }
  }

  // One finished sale, rated by both sides.
  const addressId = (await call('POST', '/addresses', { label: 'البيت', governorate: 'amman', city: 'عمّان', details: 'خلدا، شارع وصفي التل، بناية 7', phone: '0790000033', lat: 31.99, lng: 35.85 }, sara.token)).id;
  for (const [image, rating, comment] of [['01-headphones', 5, 'بائع محترم والمنتج مطابق للوصف. التوصيل سريع.'], ['07-sofa', 4, 'الكنبة مريحة جداً، والتوصيل كان بموعده.']]) {
    const listing = created[image];
    const seller = Object.values(sellers).find((s) => s.id === listing.seller.id);
    const order = (await call('POST', '/orders', { items: [{ listingId: listing.id, quantity: 1 }], addressId }, sara.token))[0];
    await call('POST', `/orders/${order.id}/pay-deposit`, { method: 'wallet' }, sara.token);
    await call('POST', `/orders/${order.id}/seller-confirm`, null, seller.token);
    for (const status of ['picked_up', 'out_for_delivery', 'delivered']) await call('POST', `/admin/orders/${order.id}/advance`, { status }, admin.token);
    await call('POST', `/orders/${order.id}/confirm-received`, null, sara.token);
    await call('POST', `/orders/${order.id}/review`, { rating, comment }, sara.token);
    await call('POST', `/orders/${order.id}/review`, { rating: 5, comment: 'مشترية ملتزمة.' }, seller.token);
  }
  // ---- a courier, and orders at every stage of the way ----
  const idDoc = await upload('34-apartment-building.jpg', 'seller_document', admin.token);
  const licenceDoc = await upload('36-land.jpg', 'seller_document', admin.token);
  await call('POST', '/admin/couriers', { phone: COURIER_PHONE, name: 'أحمد المندوب', vehicleType: 'دراجة نارية', vehiclePlate: '20-45871', idDocumentId: idDoc, licenseDocumentId: licenceDoc }, admin.token);
  const courier = await signIn(COURIER_PHONE, 'courier');
  const order = async (image, upTo) => {
    const listing = created[image];
    const seller = Object.values(sellers).find((s) => s.id === listing.seller.id);
    const placed = (await call('POST', '/orders', { items: [{ listingId: listing.id, quantity: 1 }], addressId }, sara.token))[0];
    if (upTo === 'placed') return placed;
    await call('POST', `/orders/${placed.id}/pay-deposit`, { method: 'wallet' }, sara.token);
    if (upTo === 'paid') return placed;
    await call('POST', `/orders/${placed.id}/seller-confirm`, null, seller.token);
    if (upTo === 'ready') return placed;
    // The admin team gives it to the courier, who takes it as far as asked.
    const task = (await call('GET', '/admin/deliveries', null, admin.token)).find((d) => d.orderId === placed.id);
    await call('POST', `/admin/deliveries/${task.id}/assign`, { courierId: courier.id }, admin.token);
    const step = (action, body) => call('POST', `/courier/tasks/${task.id}/${action}`, body ?? null, courier.token);
    if (upTo === 'offered') return placed;
    await step('accept');
    if (upTo === 'accepted') return placed;
    await step('picked-up');
    await step('out-for-delivery');
    if (upTo === 'on_the_way') return placed;
    const code = (await call('GET', `/orders/${placed.id}/delivery`, null, sara.token)).confirmCode;
    await step('deliver', { code, proofUploadId: await upload(`${image}.jpg`, 'delivery_proof', courier.token) });
    return placed;
  };
  await order('03-laptop', 'paid'); // waits for the seller to say the goods are ready
  await order('06-air-fryer', 'ready'); // waits for a courier
  await order('05-coffee-machine', 'offered'); // a new task on the courier's phone
  await order('09-office-chair', 'accepted'); // the courier is on the way to the seller
  await order('04-smartwatch', 'on_the_way'); // the buyer can follow it
  await order('02-smartphone', 'delivered'); // waits for the buyer to confirm receipt
  const dropped = await order('20-desk-lamp', 'paid');
  await call('POST', `/orders/${dropped.id}/cancel`, { reason: 'غيّرت رأيي، بدي لون ثاني.' }, sara.token);
  // The courier is on shift, in Amman.
  await call('POST', '/courier/availability', { available: true }, courier.token);
  await call('POST', '/courier/location', { lat: 31.963, lng: 35.905 }, courier.token).catch(() => undefined);
  console.log('orders: 9, courier tasks: 4');

  // A chat about the laptop.
  const chat = await call('POST', '/conversations', { listingId: created['03-laptop'].id }, sara.token);
  await call('POST', `/conversations/${chat.id}/messages`, { body: 'مرحبا، اللابتوب لسا متوفر؟ وفي كفالة؟' }, sara.token);
  await call('POST', `/conversations/${chat.id}/messages`, { body: 'أهلاً وسهلاً، متوفر وعليه كفالة سنة. التوصيل عبر بيعلي لباب البيت.' }, sellers.tech.token);
  await call('POST', `/conversations/${chat.id}/messages`, { body: 'ممتاز، بطلبه اليوم.' }, sara.token);

  // ---- banners ----
  for (const [file, placement, title, main] of [
    ['banner-home.jpg', 'home', 'عروض نهاية الأسبوع'],
    ['banner-auctions.jpg', 'auctions', 'مزادات هذا الأسبوع'],
    ['banner-furniture.jpg', 'category', 'أثاث البيت الجديد', 'furniture'],
    ['banner-electronics.jpg', 'category', 'أحدث الإلكترونيات', 'electronics'],
  ]) {
    const imageId = await upload(file, 'banner_image', admin.token);
    await call('POST', '/admin/banners', { placement, title, imageId, ...(main ? { categoryId: categories.find((c) => c.slug === main).id } : {}) }, admin.token);
  }
  console.log('banners: 4');
  console.log(`Done. Buyer ${BUYER_PHONE}, seller ${SELLER_PHONE}, courier ${COURIER_PHONE}, admin ${ADMIN_PHONE}.`);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
