import type { CountryCode } from 'libphonenumber-js';
import { join } from 'node:path';

export interface Env {
  nodeEnv: string;
  port: number;
  databaseUrl: string;
  jwtSecret: string;
  otpPepper: string;
  defaultPhoneRegion?: CountryCode;
  smsProvider: 'console';
  otpDevEcho: boolean;
  adminPhones: string[];
  corsOrigins: string[];
  trustProxy: boolean;
  /** Where LocalDiskStorage keeps uploaded files. */
  uploadDir: string;
  /** Set when files go to an S3-compatible bucket (Wasabi) instead of the local disk. */
  /**
   * The public demo: a fixed sign-in code for a fixed list of numbers, nothing
   * real is sent or charged, and the sensitive admin actions are locked.
   */
  demo?: { code: string; phones: string[]; seedKey: string; showAccounts: boolean };
  s3?: { endpoint: string; region: string; bucket: string; accessKeyId: string; secretAccessKey: string };
}

export const ENV = Symbol('ENV');

function required(source: NodeJS.ProcessEnv, key: string): string {
  const value = source[key];
  if (!value) throw new Error(`Missing required env var ${key}`);
  return value;
}

function list(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Reads and validates configuration once at boot; a bad config fails fast. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const nodeEnv = source.NODE_ENV ?? 'development';
  const jwtSecret = required(source, 'JWT_SECRET');
  const otpPepper = required(source, 'OTP_PEPPER');
  if (jwtSecret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters');
  if (otpPepper.length < 32) throw new Error('OTP_PEPPER must be at least 32 characters');

  const smsProvider = source.SMS_PROVIDER ?? 'console';
  if (smsProvider !== 'console') throw new Error(`Unknown SMS_PROVIDER "${smsProvider}"`);

  const otpDevEcho = source.OTP_DEV_ECHO === 'true';
  if (nodeEnv === 'production') {
    if (otpDevEcho) throw new Error('OTP_DEV_ECHO must be off in production');
    // The SMS provider, push and the file bucket are connected from the panel.
    // Until SMS is, only these numbers can sign in (their codes are printed in the server log).
    if (list(source.ADMIN_PHONES).length === 0) throw new Error('ADMIN_PHONES must name at least one admin in production');
    if (/change-me/.test(jwtSecret) || /change-me/.test(otpPepper)) {
      throw new Error('JWT_SECRET / OTP_PEPPER still hold the example values');
    }
  }

  let demo: Env['demo'];
  if (source.DEMO_MODE === 'true') {
    const code = source.DEMO_OTP_CODE ?? '';
    const phones = list(source.DEMO_PHONES);
    const seedKey = source.DEMO_SEED_KEY ?? '';
    if (!/^\d{6}$/.test(code)) throw new Error('DEMO_OTP_CODE must be 6 digits');
    if (phones.length === 0) throw new Error('DEMO_PHONES must list the demo numbers');
    if (seedKey.length < 32) throw new Error('DEMO_SEED_KEY must be at least 32 characters');
    // The sign-in screens list the demo accounts for one-tap entry, unless this is switched off.
    demo = { code, phones, seedKey, showAccounts: source.DEMO_SHOW_ACCOUNTS !== 'false' };
  }

  const region = source.DEFAULT_PHONE_REGION?.trim().toUpperCase();

  const storageDriver = source.STORAGE_DRIVER ?? 'local';
  if (storageDriver !== 'local' && storageDriver !== 's3') throw new Error(`Unknown STORAGE_DRIVER "${storageDriver}"`);
  const s3 =
    storageDriver === 's3'
      ? {
          endpoint: required(source, 'S3_ENDPOINT'),
          region: required(source, 'S3_REGION'),
          bucket: required(source, 'S3_BUCKET'),
          accessKeyId: required(source, 'S3_ACCESS_KEY_ID'),
          secretAccessKey: required(source, 'S3_SECRET_ACCESS_KEY'),
        }
      : undefined;

  return {
    nodeEnv,
    port: Number(source.PORT ?? 4000),
    databaseUrl: required(source, 'DATABASE_URL'),
    jwtSecret,
    otpPepper,
    defaultPhoneRegion: region ? (region as CountryCode) : undefined,
    smsProvider,
    otpDevEcho,
    adminPhones: list(source.ADMIN_PHONES),
    corsOrigins: list(source.CORS_ORIGINS),
    trustProxy: source.TRUST_PROXY === 'true',
    uploadDir: source.UPLOAD_DIR || join(process.cwd(), 'storage'),
    demo,
    s3,
  };
}
