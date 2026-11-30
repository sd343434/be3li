import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import type { Listing, PublicSettings } from '@be3li/shared';
import { apiGet, mediaUrl, SITE_URL } from '../../../lib/server-api';
import { SiteFooter, SiteHeader } from '../../SiteHeader';
import { ListingView } from './ListingView';

type Props = { params: Promise<{ id: string }> };
const UUID = /^[0-9a-f-]{36}$/i;
const load = (id: string) => (UUID.test(id) ? apiGet<Listing>(`/listings/${id}`) : Promise.resolve(null));

/** Title, description and photo for search engines and for links shared in chats. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const listing = await load((await params).id);
  if (!listing) return { title: 'الإعلان غير موجود', robots: { index: false } };
  const description = listing.description.replace(/\s+/g, ' ').slice(0, 160);
  const image = listing.coverImageId ? [mediaUrl(listing.coverImageId)] : [];
  return {
    title: `${listing.title} — ${listing.city}`,
    description,
    alternates: { canonical: `${SITE_URL}/listing/${listing.id}` },
    openGraph: { title: listing.title, description, images: image, url: `${SITE_URL}/listing/${listing.id}`, type: 'website' },
    twitter: { card: 'summary_large_image', title: listing.title, description, images: image },
  };
}

export default async function ListingPage({ params }: Props) {
  const { id } = await params;
  const listing = await load(id);
  // A listing the public cannot see may still be its owner's: the browser tries again with the session.
  if (listing?.auction) redirect(`/auction/${listing.auction.id}`);
  if (!listing && !UUID.test(id)) notFound();
  const currency = listing ? ((await apiGet<PublicSettings>('/settings', 300))?.currency ?? null) : null;
  const jsonLd = listing
    ? {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: listing.title,
        description: listing.description,
        image: listing.imageIds.map(mediaUrl),
        offers: { '@type': 'Offer', price: listing.price, ...(currency ? { priceCurrency: currency } : {}), availability: listing.quantity > 0 ? 'https://schema.org/InStock' : 'https://schema.org/SoldOut', url: `${SITE_URL}/listing/${listing.id}` },
      }
    : null;
  return (
    <>
      <SiteHeader />
      <main className="container">
        {jsonLd ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} /> : null}
        <ListingView id={id} initial={listing} />
      </main>
      <SiteFooter />
    </>
  );
}
