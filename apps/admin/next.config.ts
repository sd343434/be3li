import type { NextConfig } from 'next';

const config: NextConfig = {
  // Workspace packages ship TypeScript source; Next compiles them.
  transpilePackages: ['@be3li/ui', '@be3li/shared', '@be3li/web-kit'],
};

export default config;
