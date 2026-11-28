const { chromium } = require('playwright');
const fs = require('fs');
const RAW = process.argv[2], OUT = process.argv[3];
const API = 'http://localhost:4000', APP = 'http://localhost:8081';
const j = (path, body) => fetch(API + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
const get = (path) => fetch(API + path).then((r) => r.json());
const F = '/home/user/be3li/node_modules/@expo-google-fonts/readex-pro';
const font = (w, file) => `@font-face{font-family:Readex;font-weight:${w};src:url(data:font/ttf;base64,${fs.readFileSync(`${F}/${file}`).toString('base64')})}`;
const FONTS = font(400, '400Regular/ReadexPro_400Regular.ttf') + font(600, '600SemiBold/ReadexPro_600SemiBold.ttf') + font(700, '700Bold/ReadexPro_700Bold.ttf');
const MARK = (size, color) => `<svg width="${size * 40 / 66}" height="${size}" viewBox="0 0 40 66" fill="none"><path d="M7 15 A12 12 0 1 1 19 27 A12 12 0 0 1 19 51 H4 M12 43 L4 51 L12 59" stroke="${color}" stroke-width="7.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const LOGO = (h, ink, accent) => `<span style="display:inline-flex;align-items:center;direction:ltr;font:700 ${h}px Readex;color:${ink};letter-spacing:-.02em;line-height:1">be<span style="display:inline-flex;margin:0 ${h * 0.03}px;transform:translateY(${h * 0.06}px)">${MARK(h * 0.92, accent)}</span>li</span>`;

(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  // ---- 1. raw screens from the running app, at 3x ----
  if (!fs.existsSync(`${RAW}/order.png`)) {
  const otp = await j('/auth/otp/request', { phone: '+962790000033' });
  const { user, ...tokens } = await j('/auth/otp/verify', { phone: '+962790000033', code: otp.devCode, app: 'mobile' });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });
  await ctx.addInitScript((t) => localStorage.setItem('be3li.mobile.tokens', JSON.stringify(t)), tokens);
  const p = await ctx.newPage();
  const listings = [...(await get('/listings?market=new')).items, ...(await get('/listings?market=new&page=2')).items];
  const find = (t) => listings.find((l) => l.title.includes(t));
  const snap = async (name, wait = 1500) => { await p.waitForTimeout(wait); await p.screenshot({ path: `${RAW}/${name}.png` }); };
  await p.goto(APP + '/'); await p.getByTestId('listing-card').first().waitFor(); await p.getByTestId('category-chip').filter({ hasText: 'إلكترونيات' }).click(); await snap('home', 2200);
  await p.goto(APP + '/reels'); await p.getByTestId('reel').first().waitFor(); await p.waitForTimeout(800);
  // The handbag reel is third in the feed: swipe to it.
  for (let i = 0; i < 4; i++) {
    const current = await p.evaluate(() => [...document.querySelectorAll('[data-testid="reel"]')].find((el) => { const r = el.getBoundingClientRect(); return r.top > -50 && r.top < 50; })?.querySelector('[data-testid="reel-title"]')?.textContent ?? '');
    if (current.includes('شنطة')) break;
    await p.mouse.move(195, 400); await p.mouse.wheel(0, 775); await p.waitForTimeout(1100);
  }
  await snap('reels', 1200);
  await p.goto(APP + '/auctions'); await p.getByTestId('auction-row').first().waitFor(); await snap('auctions', 1800);
  await p.getByTestId('auction-row').first().click(); await p.getByTestId('auction-panel').waitFor(); await p.mouse.wheel(0, 330); await snap('auction', 1500);
  await p.goto(`${APP}/listing/${find('سماعات').id}`); await p.getByTestId('listing-price').waitFor(); await snap('product', 1800);
  await p.goto(`${APP}/listing/${find('فيلا').id}`); await p.getByTestId('spec-tile').first().waitFor(); await snap('property', 1800);
  await p.goto(APP + '/chats'); await p.getByTestId('chat-row').first().click(); await p.getByTestId('message-mine').first().waitFor(); await snap('chat', 1500);
  await p.goto(APP + '/orders'); await p.waitForTimeout(1500); await p.getByText('طلب رقم').first().click(); await snap('order', 2000);

  }
  // ---- 2. marketing frames ----
  const img = (name) => `data:image/png;base64,${fs.readFileSync(`${RAW}/${name}.png`).toString('base64')}`;
  const SHOTS = [
    ['home', 'كل شي بتدوّر عليه', 'جديد ومستعمل، بمكان واحد', '#FF5B1F', '#121826'],
    ['reels', 'شوف المنتج قبل ما تشتري', 'ريلز من البائعين واشترِ بكبسة', '#121826', '#FFFFFF'],
    ['auctions', 'مزادات كل يوم', 'زايد واربح بأفضل سعر', '#6D3FE0', '#FFFFFF'],
    ['product', 'ادفع عربون بسيط', 'والباقي عند الاستلام — وإحنا منوصّل', '#FFF1E8', '#121826'],
    ['property', 'عقارات للبيع والإيجار', 'تواصل مع المعلن مباشرة', '#12A594', '#FFFFFF'],
    ['chat', 'راسل البائع بأمان', 'وتتبّع طلبك لحد باب البيت', '#121826', '#FFFFFF'],
  ];
  const frame = (W, H, [shot, title, sub, bg, fg]) => {
    const pad = W * 0.07, titleSize = W * 0.082, subSize = W * 0.043;
    const phoneW = W * 0.74, phoneH = phoneW * (844 / 390);
    return `<html><head><style>${FONTS}*{box-sizing:border-box;margin:0}body{width:${W}px;height:${H}px;background:${bg};font-family:Readex;overflow:hidden;position:relative}</style></head><body>
      <div dir="rtl" style="padding:${H * 0.055}px ${pad}px 0;text-align:center;color:${fg}">
        <div id="title" style="font-weight:700;font-size:${titleSize}px;line-height:1.35;white-space:nowrap">${title}</div>
        <div style="font-weight:400;font-size:${subSize}px;line-height:1.6;opacity:.88;margin-top:${W * 0.012}px">${sub}</div>
      </div>
      <div style="position:absolute;left:${(W - phoneW) / 2}px;top:${H * 0.215}px;width:${phoneW}px;height:${phoneH}px;border-radius:${phoneW * 0.105}px;background:#0B0F19;padding:${phoneW * 0.022}px;box-shadow:0 ${W * 0.03}px ${W * 0.09}px rgba(0,0,0,.28)">
        <img src="${img(shot)}" style="width:100%;height:100%;object-fit:cover;object-position:top;border-radius:${phoneW * 0.085}px;display:block"/>
      </div>
      <script>document.fonts.ready.then(()=>{const t=document.getElementById('title');let s=parseFloat(t.style.fontSize);while(t.scrollWidth>t.clientWidth&&s>20){s-=2;t.style.fontSize=s+'px';}document.body.dataset.ready='1';});</script></body></html>`;
  };
  const render = async (W, H, html, path) => { const pg = await browser.newPage({ viewport: { width: W, height: H } }); await pg.setContent(html); if (html.includes('id="title"')) await pg.waitForSelector('body[data-ready]'); await pg.waitForTimeout(300); await pg.screenshot({ path }); await pg.close(); };
  for (const [i, s] of SHOTS.entries()) {
    const n = String(i + 1).padStart(2, '0');
    await render(1290, 2796, frame(1290, 2796, s), `${OUT}/app-store/iphone-6.9-${n}-${s[0]}.png`);
    await render(1242, 2208, frame(1242, 2208, s), `${OUT}/app-store/iphone-5.5-${n}-${s[0]}.png`);
    await render(1080, 1920, frame(1080, 1920, s), `${OUT}/google-play/phone-${n}-${s[0]}.png`);
  }

  // ---- 3. icons and the Play feature graphic ----
  const icon = (size, radius) => `<html><body style="margin:0;width:${size}px;height:${size}px;background:#FF5B1F;display:flex;align-items:center;justify-content:center;border-radius:${radius}px">${MARK(size * 0.6, '#FFFFFF')}</body></html>`;
  await render(1024, 1024, icon(1024, 0), `${OUT}/app-store/app-icon-1024.png`);
  await render(512, 512, icon(512, 0), `${OUT}/google-play/app-icon-512.png`);
  const feature = `<html><head><style>${FONTS}*{margin:0}</style></head><body style="width:1024px;height:500px;background:#FF5B1F;font-family:Readex;overflow:hidden;position:relative">
    <div style="position:absolute;left:56px;top:0;bottom:0;width:480px;display:flex;flex-direction:column;justify-content:center;gap:16px">
      ${LOGO(92, '#121826', '#FFFFFF')}
      <div dir="rtl" style="font-weight:700;font-size:37px;color:#121826;line-height:1.35;text-align:left;white-space:nowrap">اعرض، بيع، وإحنا منوصّل</div>
      <div dir="rtl" style="font-size:22px;color:#121826;opacity:.85;text-align:left;white-space:nowrap">جديد · مستعمل · مزادات · عقارات</div>
    </div>
    <div style="position:absolute;right:44px;top:60px;width:214px;height:463px;border-radius:28px;background:#0B0F19;padding:6px;transform:rotate(6deg);box-shadow:0 20px 50px rgba(0,0,0,.3)"><img src="${img('home')}" style="width:100%;height:100%;object-fit:cover;object-position:top;border-radius:22px"/></div>
    <div style="position:absolute;right:262px;top:128px;width:190px;height:411px;border-radius:26px;background:#0B0F19;padding:6px;transform:rotate(-5deg);box-shadow:0 20px 50px rgba(0,0,0,.3)"><img src="${img('auctions')}" style="width:100%;height:100%;object-fit:cover;object-position:top;border-radius:20px"/></div>
  </body></html>`;
  await render(1024, 500, feature, `${OUT}/google-play/feature-graphic-1024x500.png`);

  // ---- 4. the courier app «توصيل بيعلي» (served on :8082) ----
  const COURIER = 'http://localhost:8082';
  const up = await fetch(COURIER).then((r) => r.ok).catch(() => false);
  if (up) {
    const cOtp = await j('/auth/otp/request', { phone: '+962791112201' });
    const { user: cUser, ...cTokens } = await j('/auth/otp/verify', { phone: '+962791112201', code: cOtp.devCode, app: 'courier' });
    await fetch(API + '/courier/availability', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cTokens.accessToken}` }, body: JSON.stringify({ available: true }) });
    const cctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, geolocation: { latitude: 31.9539, longitude: 35.9106 }, permissions: ['geolocation'] });
    await cctx.addInitScript((t) => localStorage.setItem('be3li.courier.tokens', JSON.stringify(t)), cTokens);
    const c = await cctx.newPage();
    const csnap = async (name) => { await c.waitForTimeout(1200); await c.screenshot({ path: `${RAW}/courier-${name}.png` }); };
    await c.goto(COURIER + '/'); await c.getByTestId('task').first().waitFor(); await csnap('home');
    const statuses = await c.getByTestId('task-status').allInnerTexts();
    const at = (text) => Math.max(0, statuses.findIndex((x) => x.includes(text)));
    await c.getByTestId('task').nth(at('استلم')).scrollIntoViewIfNeeded(); await c.mouse.wheel(0, 60); await csnap('task');
    await c.getByTestId('proof-code').first().scrollIntoViewIfNeeded().catch(() => {}); await c.mouse.wheel(0, -420); await csnap('proof');
    const cShots = [
      ['courier-home', 'مهام التوصيل بتوصلك أول بأول', 'فعّل «متاح» وابدأ الشغل', '#121826', '#FFFFFF'],
      ['courier-task', 'كل تفاصيل المهمة قدامك', 'عنوان البائع والمشتري والخريطة والاتصال', '#FF5B1F', '#121826'],
      ['courier-proof', 'تسليم موثّق وآمن', 'صورة للطلب ورمز استلام من المشتري', '#121826', '#FFFFFF'],
    ];
    for (const dir of ['courier/app-store', 'courier/google-play']) fs.mkdirSync(`${OUT}/${dir}`, { recursive: true });
    for (const [i, s] of cShots.entries()) {
      const n = String(i + 1).padStart(2, '0'), name = s[0].replace('courier-', '');
      await render(1290, 2796, frame(1290, 2796, s), `${OUT}/courier/app-store/iphone-6.9-${n}-${name}.png`);
      await render(1242, 2208, frame(1242, 2208, s), `${OUT}/courier/app-store/iphone-5.5-${n}-${name}.png`);
      await render(1080, 1920, frame(1080, 1920, s), `${OUT}/courier/google-play/phone-${n}-${name}.png`);
    }
    const cIcon = (size) => `<html><body style="margin:0;width:${size}px;height:${size}px;background:#121826;display:flex;align-items:center;justify-content:center">${MARK(size * 0.6, '#FF5B1F')}</body></html>`;
    await render(1024, 1024, cIcon(1024), `${OUT}/courier/app-store/app-icon-1024.png`);
    await render(512, 512, cIcon(512), `${OUT}/courier/google-play/app-icon-512.png`);
    const cFeature = `<html><head><style>${FONTS}*{margin:0}</style></head><body style="width:1024px;height:500px;background:#121826;font-family:Readex;overflow:hidden;position:relative">
      <div style="position:absolute;left:56px;top:0;bottom:0;width:520px;display:flex;flex-direction:column;justify-content:center;gap:16px">
        <div style="display:flex;align-items:center;gap:18px"><div style="width:84px;height:84px;border-radius:20px;background:#FF5B1F;display:flex;align-items:center;justify-content:center">${MARK(52, '#121826')}</div><div dir="rtl" style="font-weight:700;font-size:52px;color:#fff;white-space:nowrap">توصيل بيعلي</div></div>
        <div dir="rtl" style="font-weight:700;font-size:34px;color:#fff;line-height:1.35;text-align:left;white-space:nowrap">وصّل الطلبات واكسب يومياً</div>
        <div dir="rtl" style="font-size:22px;color:#fff;opacity:.8;text-align:left;white-space:nowrap">مهام قريبة منك · أجرة واضحة · تسليم موثّق</div>
      </div>
      <div style="position:absolute;right:60px;top:56px;width:220px;height:476px;border-radius:28px;background:#0B0F19;border:2px solid #2a3142;padding:6px;transform:rotate(5deg);box-shadow:0 20px 50px rgba(0,0,0,.4)"><img src="${img('courier-home')}" style="width:100%;height:100%;object-fit:cover;object-position:top;border-radius:22px"/></div>
    </body></html>`;
    await render(1024, 500, cFeature, `${OUT}/courier/google-play/feature-graphic-1024x500.png`);
  } else {
    console.log('courier app not running on :8082 — skipped its assets');
  }
  await browser.close();
  console.log('done');
})().catch((e) => { console.error(e); process.exit(1); });
