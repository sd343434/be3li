import type { NextConfig } from 'next';

// Set at build time for a copy that is shown inside another site (the demo):
// the only pages allowed to frame this one, e.g. "https://app.example.com".
const frameAncestors = process.env.FRAME_ANCESTORS?.trim();

const config: NextConfig = {
  // Workspace packages ship TypeScript source; Next compiles them.
  transpilePackages: ['@be3li/ui', '@be3li/shared', '@be3li/web-kit'],
  async headers() {
    return frameAncestors ? [{ source: '/:path*', headers: [{ key: 'Content-Security-Policy', value: `frame-ancestors ${frameAncestors}` }] }] : [];
  },
};

export default config;
