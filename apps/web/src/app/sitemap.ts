import type { MetadataRoute } from 'next';
import type { ListingCard, ListingPage } from '@be3li/shared';
import { apiGet, SITE_URL } from '../lib/server-api';

export const revalidate = 3600;

/** The home page and the newest listings and auctions, for search engines. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages = await Promise.all((['new', 'used'] as const).flatMap((market) => [1, 2, 3].map((page) => apiGet<ListingPage>(`/listings?market=${market}&page=${page}`, 3600))));
  const auctions = (await apiGet<ListingCard[]>('/auctions', 3600)) ?? [];
  const listings = pages.flatMap((p) => p?.items ?? []).filter((l) => !l.auction);
  return [
    { url: SITE_URL, changeFrequency: 'hourly', priority: 1 },
    ...listings.map((l) => ({ url: `${SITE_URL}/listing/${l.id}`, lastModified: l.createdAt, changeFrequency: 'daily' as const, priority: 0.7 })),
    ...auctions.map((l) => ({ url: `${SITE_URL}/auction/${l.auction!.id}`, changeFrequency: 'hourly' as const, priority: 0.8 })),
  ];
}
