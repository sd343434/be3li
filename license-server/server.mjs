// خادم تراخيص بيعلي: بيولّد أكواد التفعيل (بيع دائم أو إيجار شهري) وبيربط كل كود بدومين واحد،
// وبيستقبل طلبات التخصيص من لوحات العملاء ومن صفحة /customize.
// ملف واحد بدون مكتبات. التشغيل:  ADMIN_KEY=... PUBLIC_URL=https://... node server.mjs
// هذا المجلد ما بينزل بملف البيع (.gitattributes)، والمفتاح الخاص بيضل على خادمك.
import { createServer } from 'node:http';
import { createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, randomUUID, sign, timingSafeEqual, verify } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 4100);
const DATA_DIR = process.env.DATA_DIR ?? join(HERE, 'data');
const ADMIN_KEY = process.env.ADMIN_KEY ?? '';
const PUBLIC_URL = (process.env.PUBLIC_URL ?? `http://localhost:${PORT}`).replace(/\/$/, '');
if (ADMIN_KEY.length < 16) {
  console.error('ADMIN_KEY must be at least 16 characters');
  process.exit(1);
}

mkdirSync(DATA_DIR, { recursive: true });
const KEYS_FILE = join(DATA_DIR, 'keys.json');
const CODES_FILE = join(DATA_DIR, 'codes.json');
const REQUESTS_FILE = join(DATA_DIR, 'requests.json');
/** A rented copy keeps working this long after its paid days end, with a warning in its panel. */
const GRACE_DAYS = 3;
const DAY = 24 * 60 * 60 * 1000;

// The signing key is made once. Products carry the public half and trust only licences signed by this one.
if (!existsSync(KEYS_FILE)) {
  const pair = generateKeyPairSync('ed25519');
  writeFileSync(
    KEYS_FILE,
    JSON.stringify({
      privateKey: pair.privateKey.export({ type: 'pkcs8', format: 'pem' }),
      publicKey: pair.publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
    }),
    { mode: 0o600 },
  );
}
const keys = JSON.parse(readFileSync(KEYS_FILE, 'utf8'));
const privateKey = createPrivateKey(keys.privateKey);
const publicKey = createPublicKey(privateKey);

/**
 * kind "sale": the buyer owns the copy, the code never runs out.
 * kind "rent": the code pays for `days` on its domain; the renter activates a new one each month.
 * @type {{code:string,buyer:string,kind:'sale'|'rent',days:number|null,createdAt:string,domain:string|null,activatedAt:string|null,expiresAt:string|null,revokedAt:string|null}[]}
 */
let codes = existsSync(CODES_FILE) ? JSON.parse(readFileSync(CODES_FILE, 'utf8')) : [];
/** @type {{id:string,createdAt:string,source:'panel'|'site',name:string,whatsapp:string,details:string,code:string|null,domain:string|null,done:boolean}[]} */
let requests = existsSync(REQUESTS_FILE) ? JSON.parse(readFileSync(REQUESTS_FILE, 'utf8')) : [];
function write(file, value) {
  writeFileSync(`${file}.tmp`, JSON.stringify(value, null, 2), { mode: 0o600 });
  renameSync(`${file}.tmp`, file);
}
const save = () => write(CODES_FILE, codes);

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no look-alikes (0/O, 1/I)
function newCode() {
  const bytes = randomBytes(16);
  const chars = [...bytes].map((b) => ALPHABET[b % 32]);
  return `BE3LI-${[0, 4, 8, 12].map((i) => chars.slice(i, i + 4).join('')).join('-')}`;
}
const cleanCode = (value) => String(value ?? '').trim().toUpperCase();
const DOMAIN = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

function issue(entry) {
  const claim = { code: entry.code, domain: entry.domain, buyer: entry.buyer, kind: entry.kind ?? 'sale', expiresAt: entry.expiresAt ?? null, graceDays: GRACE_DAYS, issuedAt: new Date().toISOString() };
  const payload = Buffer.from(JSON.stringify(claim)).toString('base64url');
  return `${payload}.${sign(null, Buffer.from(payload), privateKey).toString('base64url')}`;
}

// A few tries a minute per address: enough for a buyer, useless for guessing codes.
const RATE_LIMIT = Number(process.env.RATE_LIMIT ?? 10);
const tries = new Map();
function limited(ip) {
  const now = Date.now();
  const recent = (tries.get(ip) ?? []).filter((t) => now - t < 60_000);
  recent.push(now);
  tries.set(ip, recent);
  if (tries.size > 10_000) tries.clear();
  return recent.length > RATE_LIMIT;
}

/** The licence a panel sends along, if it is one of ours. */
function readLicense(token) {
  const [payload, signature] = String(token ?? '').split('.');
  if (!payload || !signature || !verify(null, Buffer.from(payload), publicKey, Buffer.from(signature, 'base64url'))) return null;
  return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
}

/**
 * When a month's code starts counting. Paid before the last month (or its grace) ran out: from that month's
 * end, so the days of grace are not free. Paid later, or for the first time: from now.
 */
function rentStart(domain, now) {
  const last = Math.max(0, ...codes.filter((c) => c.kind === 'rent' && c.domain === domain && !c.revokedAt && c.expiresAt).map((c) => Date.parse(c.expiresAt)));
  return now <= last + GRACE_DAYS * DAY ? Math.max(last, 0) : now;
}

function isAdmin(req) {
  const given = Buffer.from(String(req.headers.authorization ?? '').replace(/^Bearer /, ''));
  const wanted = Buffer.from(ADMIN_KEY);
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}

function send(res, status, body, type = 'application/json; charset=utf-8') {
  const data = typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(data);
}
async function readJson(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 10_000) throw new Error('too large');
  }
  const body = raw ? JSON.parse(raw) : {};
  return body && typeof body === 'object' ? body : {};
}

const PAGE = readFileSync(join(HERE, 'admin.html'), 'utf8');
const CUSTOMIZE_PAGE = readFileSync(join(HERE, 'customize.html'), 'utf8');
const clientIp = (req) => String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '').split(',')[0].trim();

const server = createServer(async (req, res) => {
  try {
    const { pathname } = new URL(req.url ?? '/', 'http://x');
    const route = `${req.method} ${pathname}`;

    if (route === 'GET /') return send(res, 200, PAGE, 'text/html; charset=utf-8');
    if (route === 'GET /customize') return send(res, 200, CUSTOMIZE_PAGE, 'text/html; charset=utf-8');
    if (route === 'GET /health') return send(res, 200, { status: 'ok' });
    // What a product needs to trust this server (scripts/package.sh writes it into the package).
    if (route === 'GET /issuer') return send(res, 200, { publicKey: keys.publicKey, url: PUBLIC_URL });

    if (route === 'POST /activate') {
      if (limited(clientIp(req))) return send(res, 429, { error: 'rate_limited' });
      const body = await readJson(req);
      const domain = String(body.domain ?? '').trim().toLowerCase();
      if (!DOMAIN.test(domain)) return send(res, 400, { error: 'bad_domain' });
      const entry = codes.find((c) => c.code === cleanCode(body.code));
      if (!entry || entry.revokedAt) return send(res, 404, { error: 'invalid_code' });
      // One code, one domain. The same domain can activate again (a reinstall); any other is refused.
      if (entry.domain && entry.domain !== domain) return send(res, 409, { error: 'already_used' });
      if (!entry.domain) {
        const now = Date.now();
        if (entry.kind === 'rent') entry.expiresAt = new Date(rentStart(domain, now) + entry.days * DAY).toISOString();
        entry.domain = domain;
        entry.activatedAt = new Date(now).toISOString();
        save();
        console.log(`activated ${entry.code} for ${domain} (${entry.buyer})`);
      }
      return send(res, 200, { license: issue(entry) });
    }

    // Installations ask now and then whether their licence still stands (not revoked, not moved to another domain).
    if (route === 'POST /check') {
      const claim = readLicense((await readJson(req)).license);
      if (!claim) return send(res, 200, { valid: false });
      const entry = codes.find((c) => c.code === claim.code);
      return send(res, 200, { valid: !!entry && !entry.revokedAt && entry.domain === claim.domain });
    }

    // A customisation request: from a customer's panel (it proves itself with its licence) or from the public form.
    if (route === 'POST /requests') {
      if (limited(clientIp(req))) return send(res, 429, { error: 'rate_limited' });
      const body = await readJson(req);
      if (body.website) return send(res, 201, { ok: true }); // a field people never see; only bots fill it
      const details = String(body.details ?? '').trim();
      const whatsapp = String(body.whatsapp ?? '').replace(/[\s()-]/g, '');
      if (details.length < 10 || details.length > 4000) return send(res, 400, { error: 'bad_details' });
      if (!/^\+?[0-9]{8,15}$/.test(whatsapp)) return send(res, 400, { error: 'bad_whatsapp' });
      const claim = body.license ? readLicense(body.license) : null;
      if (body.license && !claim) return send(res, 400, { error: 'bad_license' });
      requests.push({
        id: randomUUID(),
        createdAt: new Date().toISOString(),
        source: claim ? 'panel' : 'site',
        name: claim ? claim.buyer : String(body.name ?? '').trim().slice(0, 120),
        whatsapp,
        details,
        code: claim?.code ?? null,
        domain: claim?.domain ?? null,
        done: false,
      });
      if (requests.length > 5000) requests = requests.slice(-5000);
      write(REQUESTS_FILE, requests);
      console.log(`customisation request from ${claim?.domain ?? 'the site'}`);
      return send(res, 201, { ok: true });
    }

    if (pathname.startsWith('/admin/')) {
      if (!isAdmin(req)) return send(res, 401, { error: 'unauthorized' });
      if (route === 'GET /admin/requests') return send(res, 200, requests);
      const handled = pathname.match(/^\/admin\/requests\/([0-9a-f-]{36})\/(done|reopen)$/);
      if (req.method === 'POST' && handled) {
        const item = requests.find((r) => r.id === handled[1]);
        if (!item) return send(res, 404, { error: 'not_found' });
        item.done = handled[2] === 'done';
        write(REQUESTS_FILE, requests);
        return send(res, 200, item);
      }
      if (route === 'GET /admin/codes') return send(res, 200, codes);
      if (route === 'POST /admin/codes') {
        const body = await readJson(req);
        const buyer = String(body.buyer ?? '').trim().slice(0, 120);
        if (!buyer) return send(res, 400, { error: 'buyer_required' });
        const kind = body.kind === 'rent' ? 'rent' : 'sale';
        const days = kind === 'rent' ? Math.min(3660, Math.max(1, Math.round(Number(body.days ?? 30)) || 30)) : null;
        const entry = { code: newCode(), buyer, kind, days, createdAt: new Date().toISOString(), domain: null, activatedAt: null, expiresAt: null, revokedAt: null };
        codes.push(entry);
        save();
        return send(res, 201, entry);
      }
      const action = pathname.match(/^\/admin\/codes\/([A-Z0-9-]+)\/(revoke|restore|reset)$/);
      if (req.method === 'POST' && action) {
        const entry = codes.find((c) => c.code === action[1]);
        if (!entry) return send(res, 404, { error: 'invalid_code' });
        if (action[2] === 'revoke') entry.revokedAt = new Date().toISOString();
        if (action[2] === 'restore') entry.revokedAt = null;
        // Lets the buyer activate once more, on a new domain.
        if (action[2] === 'reset') Object.assign(entry, { domain: null, activatedAt: null, expiresAt: null });
        save();
        return send(res, 200, entry);
      }
    }
    return send(res, 404, { error: 'not_found' });
  } catch {
    return send(res, 400, { error: 'bad_request' });
  }
});
server.listen(PORT, () => console.log(`license server on :${PORT} (${PUBLIC_URL})`));
