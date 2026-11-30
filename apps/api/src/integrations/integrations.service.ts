import { Inject, Injectable, Logger } from '@nestjs/common';
import { SettingsService } from '../settings/settings.service';
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import type { IntegrationKind, IntegrationTestResult, IntegrationsView, PushIntegrationInput, SmsIntegrationInput, StorageIntegrationInput } from '@be3li/shared';
import { ApiError } from '../common/api-error';
import { normalizePhone } from '../common/phone';
import { ENV, type Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { S3Storage } from '../storage/storage.provider';
import { fcmAccessToken, parseServiceAccount } from './fcm';
import { sendHttpSms } from './http-sms';

export type SmsConfig = Required<SmsIntegrationInput>;
export type PushConfig = Required<PushIntegrationInput>;
export type StorageConfig = Required<StorageIntegrationInput>;
type Configs = { sms: SmsConfig; push: PushConfig; storage: StorageConfig };

const EMPTY: Configs = {
  sms: { enabled: false, url: '', method: 'GET', bodyType: 'json', body: '', sender: '', headerName: '', headerValue: '' },
  push: { enabled: false, serviceAccount: '' },
  storage: { enabled: false, endpoint: '', region: '', bucket: '', accessKeyId: '', secretAccessKey: '' },
};
/** The fields that are secrets: never sent back, and kept when the panel sends them empty. */
const SECRETS: { [K in IntegrationKind]: (keyof Configs[K])[] } = { sms: ['headerValue'], push: ['serviceAccount'], storage: ['secretAccessKey'] };
const KINDS: IntegrationKind[] = ['sms', 'push', 'storage'];
const CACHE_MS = 30_000;
const invalid = (message: string) => new ApiError(400, 'integration_invalid', message);

/**
 * Outside services the admin team connects from the panel: the SMS provider,
 * Firebase push, and the file bucket. Their settings are encrypted at rest
 * with a key derived from the server's secret.
 */
@Injectable()
export class IntegrationsService {
  private readonly logger = new Logger('Integrations');
  private readonly key: Buffer;
  private cache: { at: number; value: Configs } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
    private readonly settings: SettingsService,
  ) {
    this.key = createHash('sha256').update(`be3li:integrations:${env.jwtSecret}`).digest();
  }

  private seal(value: object): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const body = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64');
  }

  private open(sealed: string): Record<string, unknown> | null {
    try {
      const raw = Buffer.from(sealed, 'base64');
      const decipher = createDecipheriv('aes-256-gcm', this.key, raw.subarray(0, 12));
      decipher.setAuthTag(raw.subarray(12, 28));
      return JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8'));
    } catch {
      // The server's secret changed: what was stored can no longer be read, and has to be entered again.
      return null;
    }
  }

  private async all(): Promise<Configs> {
    if (this.cache && Date.now() - this.cache.at < CACHE_MS) return this.cache.value;
    const rows = await this.prisma.integration.findMany();
    const value = structuredClone(EMPTY) as Configs;
    for (const row of rows) {
      if (!KINDS.includes(row.kind as IntegrationKind)) continue;
      const stored = this.open(row.data);
      if (stored) Object.assign(value[row.kind as IntegrationKind], stored);
      else this.logger.warn(`The stored ${row.kind} settings cannot be read; enter them again in the panel`);
    }
    this.cache = { at: Date.now(), value };
    return value;
  }

  /** Drops what is remembered, so the next read comes from the database. */
  forget(): void {
    this.cache = null;
  }

  /** The settings of a service, or null while it is switched off. */
  async get<K extends IntegrationKind>(kind: K): Promise<Configs[K] | null> {
    // The demo never talks to an outside service: no SMS, no push, no bucket.
    if (this.env.demo) return null;
    const config = (await this.all())[kind];
    return config.enabled ? config : null;
  }

  async view(): Promise<IntegrationsView> {
    const { sms, push, storage } = await this.all();
    const { headerValue, ...smsRest } = sms;
    const { secretAccessKey, ...storageRest } = storage;
    return {
      sms: { ...smsRest, hasHeaderValue: !!headerValue },
      push: { enabled: push.enabled, hasServiceAccount: !!push.serviceAccount, projectId: push.serviceAccount ? (parseServiceAccount(push.serviceAccount)?.project_id ?? null) : null, devices: await this.prisma.deviceToken.count() },
      storage: { ...storageRest, hasSecretAccessKey: !!secretAccessKey },
    };
  }

  private httpsUrl(value: string, what: string): string {
    try {
      const url = new URL(value);
      // Plain http is for tests and development only.
      if (url.protocol !== 'https:' && !(url.protocol === 'http:' && this.env.nodeEnv !== 'production')) throw new Error('not https');
      return value.trim();
    } catch {
      throw invalid(`${what} must be an https address`);
    }
  }

  private check<K extends IntegrationKind>(kind: K, config: Configs[K]): void {
    if (!config.enabled) return; // switched off: whatever is stored just waits
    if (kind === 'sms') {
      const sms = config as SmsConfig;
      this.httpsUrl(sms.url.replace(/\{(phone|phone_digits|message|sender)\}/g, 'x'), 'The SMS address');
      if (!`${sms.url}${sms.body}`.includes('{message}')) throw invalid('The address or the body must contain {message}');
      if (!/\{phone(_digits)?\}/.test(`${sms.url}${sms.body}`)) throw invalid('The address or the body must contain {phone} or {phone_digits}');
      if (sms.headerName && !/^[A-Za-z0-9-]+$/.test(sms.headerName)) throw invalid('The header name is not valid');
    } else if (kind === 'push') {
      const account = parseServiceAccount((config as PushConfig).serviceAccount);
      if (!account) throw invalid('Paste the whole service-account JSON file from Firebase');
      if (this.env.nodeEnv === 'production' && account.token_uri !== 'https://oauth2.googleapis.com/token') throw invalid('This is not a Google service account');
    } else {
      const s3 = config as StorageConfig;
      this.httpsUrl(s3.endpoint, 'The bucket endpoint');
      if (!s3.region || !s3.bucket || !s3.accessKeyId || !s3.secretAccessKey) throw invalid('Region, bucket, access key and secret key are all required');
    }
  }

  async save<K extends IntegrationKind>(kind: K, input: Partial<Configs[K]>): Promise<IntegrationsView> {
    if (!KINDS.includes(kind)) throw new ApiError(404, 'not_found', 'Unknown integration');
    const current = (await this.all())[kind];
    const next = { ...current } as Record<string, unknown>;
    for (const field of Object.keys(EMPTY[kind])) {
      const value = (input as Record<string, unknown>)[field];
      if (value === undefined) continue;
      const expected = typeof (EMPTY[kind] as Record<string, unknown>)[field];
      if (typeof value !== expected) throw invalid(`${field} must be a ${expected}`);
      // An empty secret means "keep the one you have".
      if ((SECRETS[kind] as string[]).includes(field) && value === '') continue;
      next[field] = typeof value === 'string' ? value.trim() : value;
    }
    if (kind === 'sms') {
      if (next.method !== 'GET' && next.method !== 'POST') throw invalid('The method is GET or POST');
      if (next.bodyType !== 'json' && next.bodyType !== 'form') throw invalid('The body is JSON or a form');
    }
    this.check(kind, next as Configs[K]);
    await this.prisma.integration.upsert({ where: { kind }, create: { kind, data: this.seal(next) }, update: { data: this.seal(next) } });
    this.cache = null;
    return this.view();
  }

  /** Tries the stored settings for real, switched on or not, and reports what the service said. */
  async test(kind: IntegrationKind, input: { phone?: string }): Promise<IntegrationTestResult> {
    const config = (await this.all())[kind];
    try {
      if (kind === 'sms') {
        const phone = normalizePhone(input.phone ?? '', await this.settings.phoneRegion());
        if (!phone) throw new ApiError(400, 'phone_invalid', 'Invalid phone number');
        this.check('sms', { ...(config as SmsConfig), enabled: true });
        return { ok: true, detail: await sendHttpSms(config as SmsConfig, phone, 'بيعلي: رسالة تجريبية · be3li test message') };
      }
      if (kind === 'push') {
        this.check('push', { ...(config as PushConfig), enabled: true });
        await fcmAccessToken(parseServiceAccount((config as PushConfig).serviceAccount)!);
        return { ok: true, detail: 'Firebase accepted the service account' };
      }
      this.check('storage', { ...(config as StorageConfig), enabled: true });
      const bucket = new S3Storage(config as StorageConfig);
      const key = `healthcheck/${randomUUID()}.txt`;
      await bucket.put(key, Buffer.from('be3li'), 'text/plain');
      const back = await bucket.get(key);
      await bucket.delete(key);
      if (back.toString() !== 'be3li') throw new Error('The file read back differs from the file written');
      return { ok: true, detail: 'Wrote, read and deleted a file in the bucket' };
    } catch (e) {
      if (e instanceof ApiError && e.getStatus() === 400 && (e.getResponse() as { code: string }).code === 'phone_invalid') throw e;
      return { ok: false, detail: e instanceof ApiError ? e.message : String((e as Error)?.message ?? e).slice(0, 300) };
    }
  }
}
