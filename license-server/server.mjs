// خادم تراخيص بيعلي: بيولّد أكواد التفعيل للمشترين وبيربط كل كود بدومين واحد.
// ملف واحد بدون مكتبات. التشغيل:  ADMIN_KEY=... PUBLIC_URL=https://... node server.mjs
// هذا المجلد ما بينزل بملف البيع (.gitattributes)، والمفتاح الخاص بيضل على خادمك.
import { createServer } from 'node:http';
import { createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign, timingSafeEqual, verify } from 'node:crypto';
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

/** @type {{code:string,buyer:string,createdAt:string,domain:string|null,activatedAt:string|null,revokedAt:string|null}[]} */
let codes = existsSync(CODES_FILE) ? JSON.parse(readFileSync(CODES_FILE, 'utf8')) : [];
function save() {
  writeFileSync(`${CODES_FILE}.tmp`, JSON.stringify(codes, null, 2), { mode: 0o600 });
  renameSync(`${CODES_FILE}.tmp`, CODES_FILE);
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no look-alikes (0/O, 1/I)
function newCode() {
  const bytes = randomBytes(16);
  const chars = [...bytes].map((b) => ALPHABET[b % 32]);
  return `BE3LI-${[0, 4, 8, 12].map((i) => chars.slice(i, i + 4).join('')).join('-')}`;
}
const cleanCode = (value) => String(value ?? '').trim().toUpperCase();
const DOMAIN = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

function issue(entry) {
  const payload = Buffer.from(JSON.stringify({ code: entry.code, domain: entry.domain, buyer: entry.buyer, issuedAt: new Date().toISOString() })).toString('base64url');
  return `${payload}.${sign(null, Buffer.from(payload), privateKey).toString('base64url')}`;
}

// A few tries a minute per address: enough for a buyer, useless for guessing codes.
const tries = new Map();
function limited(ip) {
  const now = Date.now();
  const recent = (tries.get(ip) ?? []).filter((t) => now - t < 60_000);
  recent.push(now);
  tries.set(ip, recent);
  if (tries.size > 10_000) tries.clear();
  return recent.length > 10;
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

const server = createServer(async (req, res) => {
  try {
    const { pathname } = new URL(req.url ?? '/', 'http://x');
    const route = `${req.method} ${pathname}`;

    if (route === 'GET /') return send(res, 200, PAGE, 'text/html; charset=utf-8');
    if (route === 'GET /health') return send(res, 200, { status: 'ok' });
    // What a product needs to trust this server (scripts/package.sh writes it into the package).
    if (route === 'GET /issuer') return send(res, 200, { publicKey: keys.publicKey, url: PUBLIC_URL });

    if (route === 'POST /activate') {
      const ip = String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '').split(',')[0].trim();
      if (limited(ip)) return send(res, 429, { error: 'rate_limited' });
      const body = await readJson(req);
      const domain = String(body.domain ?? '').trim().toLowerCase();
      if (!DOMAIN.test(domain)) return send(res, 400, { error: 'bad_domain' });
      const entry = codes.find((c) => c.code === cleanCode(body.code));
      if (!entry || entry.revokedAt) return send(res, 404, { error: 'invalid_code' });
      // One code, one domain. The same domain can activate again (a reinstall); any other is refused.
      if (entry.domain && entry.domain !== domain) return send(res, 409, { error: 'already_used' });
      if (!entry.domain) {
        entry.domain = domain;
        entry.activatedAt = new Date().toISOString();
        save();
        console.log(`activated ${entry.code} for ${domain} (${entry.buyer})`);
      }
      return send(res, 200, { license: issue(entry) });
    }

    // Installations ask now and then whether their licence still stands (not revoked, not moved to another domain).
    if (route === 'POST /check') {
      const [payload, signature] = String((await readJson(req)).license ?? '').split('.');
      if (!payload || !signature || !verify(null, Buffer.from(payload), publicKey, Buffer.from(signature, 'base64url'))) return send(res, 200, { valid: false });
      const claim = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
      const entry = codes.find((c) => c.code === claim.code);
      return send(res, 200, { valid: !!entry && !entry.revokedAt && entry.domain === claim.domain });
    }

    if (pathname.startsWith('/admin/')) {
      if (!isAdmin(req)) return send(res, 401, { error: 'unauthorized' });
      if (route === 'GET /admin/codes') return send(res, 200, codes);
      if (route === 'POST /admin/codes') {
        const buyer = String((await readJson(req)).buyer ?? '').trim().slice(0, 120);
        if (!buyer) return send(res, 400, { error: 'buyer_required' });
        const entry = { code: newCode(), buyer, createdAt: new Date().toISOString(), domain: null, activatedAt: null, revokedAt: null };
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
        if (action[2] === 'reset') Object.assign(entry, { domain: null, activatedAt: null });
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
