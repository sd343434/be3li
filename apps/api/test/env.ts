process.env.NODE_ENV = 'test';
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://be3li:be3li@localhost:5432/be3li_test';
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-1234';
process.env.OTP_PEPPER = 'test-pepper-test-pepper-test-pepper-1234';
process.env.OTP_DEV_ECHO = 'false';
process.env.SMS_PROVIDER = 'console';
process.env.ADMIN_PHONES = '+962790000001';
process.env.DEFAULT_PHONE_REGION = 'JO';
process.env.CORS_ORIGINS = '';
process.env.UPLOAD_DIR = require('node:path').join(require('node:os').tmpdir(), 'be3li-test-uploads');
