import type { MetadataRoute } from 'next';
import { SITE_URL } from '../lib/server-api';

/** Public pages are open; personal pages are not for search engines. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/account', '/cart', '/checkout', '/orders', '/order/', '/notifications', '/login', '/sell'] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
