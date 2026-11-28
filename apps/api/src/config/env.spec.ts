import { loadEnv } from './env';

const base = {
  DATABASE_URL: 'postgresql://x',
  JWT_SECRET: 'a'.repeat(32),
  OTP_PEPPER: 'b'.repeat(32),
};

describe('loadEnv', () => {
  it('loads a valid development config', () => {
    const env = loadEnv({ ...base, ADMIN_PHONES: '+1, +2', DEFAULT_PHONE_REGION: 'jo' });
    expect(env.adminPhones).toEqual(['+1', '+2']);
    expect(env.defaultPhoneRegion).toBe('JO');
    expect(env.otpDevEcho).toBe(false);
  });

  it('refuses short secrets', () => {
    expect(() => loadEnv({ ...base, JWT_SECRET: 'short' })).toThrow(/JWT_SECRET/);
  });

  it('refuses development shortcuts in production', () => {
    expect(() => loadEnv({ ...base, NODE_ENV: 'production', OTP_DEV_ECHO: 'true' })).toThrow(/OTP_DEV_ECHO/);
    // No SMS provider or card gateway is demanded at boot: SMS is connected from the panel and payment is by transfer.
    expect(() => loadEnv({ ...base, NODE_ENV: 'production', ADMIN_PHONES: '' })).toThrow(/ADMIN_PHONES/);
    expect(loadEnv({ ...base, NODE_ENV: 'production', ADMIN_PHONES: '+962790000001' }).nodeEnv).toBe('production');
  });

  it('uses the local disk unless an S3 bucket is fully configured', () => {
    expect(loadEnv(base).s3).toBeUndefined();
    expect(() => loadEnv({ ...base, STORAGE_DRIVER: 's3' })).toThrow(/S3_ENDPOINT/);
    expect(() => loadEnv({ ...base, STORAGE_DRIVER: 'ftp' })).toThrow(/STORAGE_DRIVER/);
    const env = loadEnv({ ...base, STORAGE_DRIVER: 's3', S3_ENDPOINT: 'https://s3.eu-central-1.wasabisys.com', S3_REGION: 'eu-central-1', S3_BUCKET: 'be3li', S3_ACCESS_KEY_ID: 'k', S3_SECRET_ACCESS_KEY: 's' });
    expect(env.s3).toMatchObject({ bucket: 'be3li', region: 'eu-central-1' });
  });
});
