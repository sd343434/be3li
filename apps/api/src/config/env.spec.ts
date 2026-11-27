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
    expect(() => loadEnv({ ...base, NODE_ENV: 'production' })).toThrow(/SMS_PROVIDER/);
  });
});
