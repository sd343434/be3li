import { execSync } from 'node:child_process';
import './env';

/** Brings the test database up to the latest migration before any test runs. */
export default function globalSetup() {
  execSync('npx prisma migrate deploy', { stdio: 'pipe', env: process.env });
}
