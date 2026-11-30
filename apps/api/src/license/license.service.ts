import { Inject, Injectable, Logger } from '@nestjs/common';
import { createPublicKey, verify, type KeyObject } from 'node:crypto';
import type { LicenseStatus } from '@be3li/shared';
import { ApiError } from '../common/api-error';
import { PrismaService } from '../prisma/prisma.service';
import { LICENSE_ISSUER, type LicenseIssuer } from './issuer';

interface Claim {
  code: string;
  domain: string;
  buyer: string;
  /** A sold copy never runs out. A rented one is paid until `expiresAt` and keeps working `graceDays` more. */
  kind?: 'sale' | 'rent';
  expiresAt?: string | null;
  graceDays?: number;
  issuedAt: string;
}
interface Stored {
  token: string;
  checkedAt: string;
}

const SETTING = 'license';
const RECHECK_MS = 24 * 60 * 60 * 1000;
const DOMAIN = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);
const DAY_MS = 24 * 60 * 60 * 1000;

/** When a rented copy stops for good: the end of its paid days plus the grace. Null for a sold copy. */
const stopsAt = (claim: Claim): number | null =>
  claim.kind === 'rent' && claim.expiresAt ? Date.parse(claim.expiresAt) + (claim.graceDays ?? 0) * DAY_MS : null;

/** The host a browser request came from, or null (apps and server-side calls send no Origin). */
export function originHost(origin: string | undefined): string | null {
  if (!origin) return null;
  try {
    return new URL(origin).hostname.toLowerCase();
  } catch {
    return null;
  }
}

/** A licence for `shop.com` covers `shop.com` and everything under it. */
const covers = (domain: string, host: string) => host === domain || host.endsWith(`.${domain}`);

/**
 * A sold copy runs only after its buyer activates it with their code. The
 * licence server binds the code to one domain and signs a licence for it;
 * this service checks the signature, and that browsers reach the platform
 * from that domain. A rented copy's licence also runs out: each month's code
 * buys its days, and after the days of grace the copy stops until the next code. Development on localhost needs no activation.
 */
@Injectable()
export class LicenseService {
  private readonly log = new Logger('License');
  private readonly key: KeyObject | null;
  private cached: { claim: Claim; stored: Stored } | null | undefined;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(LICENSE_ISSUER) private readonly issuer: LicenseIssuer,
  ) {
    this.key = issuer.publicKey ? createPublicKey({ key: Buffer.from(issuer.publicKey, 'base64'), format: 'der', type: 'spki' }) : null;
  }

  get required(): boolean {
    return this.key !== null;
  }

  /** Tests change the stored licence behind the service's back. */
  forget(): void {
    this.cached = undefined;
  }

  private read(token: string): Claim | null {
    const [payload, signature] = token.split('.');
    if (!this.key || !payload || !signature) return null;
    try {
      if (!verify(null, Buffer.from(payload), this.key, Buffer.from(signature, 'base64url'))) return null;
      const claim = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Claim;
      return typeof claim.domain === 'string' && typeof claim.code === 'string' ? claim : null;
    } catch {
      return null;
    }
  }

  private async current(): Promise<{ claim: Claim; stored: Stored } | null> {
    if (this.cached === undefined) {
      const row = await this.prisma.setting.findUnique({ where: { key: SETTING } });
      const stored = row?.value as unknown as Stored | undefined;
      const claim = stored?.token ? this.read(stored.token) : null;
      this.cached = stored && claim ? { claim, stored } : null;
    }
    const licence = this.cached;
    if (licence && Date.now() - new Date(licence.stored.checkedAt).getTime() > RECHECK_MS) void this.recheck(licence.stored.token);
    return licence;
  }

  /** Once a day: is the licence still standing at the issuer? Only a clear "no" ends it; an unreachable server changes nothing. */
  private async recheck(token: string): Promise<void> {
    const stored: Stored = { token, checkedAt: new Date().toISOString() };
    if (this.cached) this.cached.stored = stored;
    try {
      const res = await fetch(`${this.issuer.url}/check`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ license: token }), signal: AbortSignal.timeout(10_000) });
      if (!res.ok) return;
      const body = (await res.json()) as { valid?: boolean };
      if (body.valid === false) {
        this.log.warn('The licence was withdrawn by its issuer');
        await this.prisma.setting.deleteMany({ where: { key: SETTING } });
        this.cached = null;
      } else {
        await this.prisma.setting.updateMany({ where: { key: SETTING }, data: { value: { ...stored } } });
      }
    } catch {
      // Try again tomorrow.
    }
  }

  async status(origin: string | undefined): Promise<LicenseStatus> {
    if (!this.required) return { required: false, active: true, domain: null, kind: null, expiresAt: null, stopsAt: null };
    const host = originHost(origin);
    const licence = await this.current();
    const local = host !== null && LOCAL.has(host);
    const end = licence ? stopsAt(licence.claim) : null;
    const live = licence !== null && (end === null || Date.now() <= end);
    return {
      required: true,
      active: local || (live && (host === null || covers(licence.claim.domain, host))),
      domain: licence?.claim.domain ?? null,
      kind: licence ? (licence.claim.kind ?? 'sale') : null,
      expiresAt: licence?.claim.kind === 'rent' ? (licence.claim.expiresAt ?? null) : null,
      stopsAt: end === null ? null : new Date(end).toISOString(),
    };
  }

  /** Throws unless this copy may answer the request. */
  async assert(origin: string | undefined): Promise<void> {
    if (!this.required) return;
    if (!(await this.status(origin)).active) throw new ApiError(403, 'license_required', 'This copy is not activated for this domain');
  }

  /** Spends the buyer's code on `domain`, which must be the panel's own domain or its parent. */
  async activate(code: string, domainInput: string, origin: string | undefined): Promise<LicenseStatus> {
    if (!this.required) return this.status(origin);
    const domain = domainInput.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    const host = originHost(origin);
    // The code is spent on a domain the admin is really on: the panel's own host, or the one right above it
    // (admin.shop.com → shop.com). Anything wider — "com" — is not theirs to claim.
    if (!DOMAIN.test(domain) || !host || !(host === domain || host.split('.').slice(1).join('.') === domain)) {
      throw new ApiError(400, 'license_domain_invalid', 'Activate from the admin panel on the domain itself');
    }

    let res: Response;
    try {
      res = await fetch(`${this.issuer.url}/activate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, domain }), signal: AbortSignal.timeout(15_000) });
    } catch {
      throw new ApiError(502, 'license_unreachable', 'The licence server could not be reached');
    }
    if (res.status === 409) throw new ApiError(409, 'license_used', 'This code is already activated on another domain');
    if (res.status === 404 || res.status === 400) throw new ApiError(400, 'license_invalid', 'Invalid activation code');
    if (!res.ok) throw new ApiError(502, 'license_unreachable', 'The licence server could not be reached');

    const token = String(((await res.json()) as { license?: string }).license ?? '');
    const claim = this.read(token);
    if (!claim || claim.domain !== domain) throw new ApiError(502, 'license_unreachable', 'The licence server sent an unusable licence');

    // A month's code that was already used up (activated again after its days ran out) opens nothing.
    const end = stopsAt(claim);
    if (end !== null && Date.now() > end) throw new ApiError(400, 'license_expired', 'This code has run out; a new one is needed');

    const stored: Stored = { token, checkedAt: new Date().toISOString() };
    await this.prisma.setting.upsert({ where: { key: SETTING }, create: { key: SETTING, value: { ...stored } }, update: { value: { ...stored } } });
    this.cached = { claim, stored };
    return this.status(origin);
  }

  /** Sends the admin's customisation request to the seller, signed with this copy's licence. */
  async requestCustomization(details: string, whatsapp: string): Promise<void> {
    const licence = this.required ? await this.current() : null;
    if (!licence) throw new ApiError(400, 'license_required', 'Only an activated copy can send a request');
    let res: Response;
    try {
      res = await fetch(`${this.issuer.url}/requests`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ license: licence.stored.token, details, whatsapp }), signal: AbortSignal.timeout(15_000) });
    } catch {
      throw new ApiError(502, 'license_unreachable', 'The licence server could not be reached');
    }
    if (res.status === 400) throw new ApiError(400, 'validation_failed', 'The request was not accepted');
    if (!res.ok) throw new ApiError(502, 'license_unreachable', 'The licence server could not be reached');
  }
}
