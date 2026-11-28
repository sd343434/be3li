import type { Metadata } from 'next';
import type { AuctionDetail } from '@be3li/shared';
import { apiGet, mediaUrl, SITE_URL } from '../../../lib/server-api';
import { SiteFooter, SiteHeader } from '../../SiteHeader';
import { AuctionView } from './AuctionView';

type Props = { params: Promise<{ id: string }> };
const UUID = /^[0-9a-f-]{36}$/i;
const load = (id: string) => (UUID.test(id) ? apiGet<AuctionDetail>(`/auctions/${id}`, 5) : Promise.resolve(null));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const detail = await load((await params).id);
  if (!detail) return { title: 'المزاد غير موجود', robots: { index: false } };
  const { listing, auction } = detail;
  const description = listing.description.replace(/\s+/g, ' ').slice(0, 160);
  const image = listing.coverImageId ? [mediaUrl(listing.coverImageId)] : [];
  return {
    title: `مزاد: ${listing.title}`,
    description,
    alternates: { canonical: `${SITE_URL}/auction/${auction.id}` },
    openGraph: { title: `مزاد: ${listing.title}`, description, images: image, url: `${SITE_URL}/auction/${auction.id}` },
  };
}

export default async function AuctionPage({ params }: Props) {
  const { id } = await params;
  return (
    <>
      <SiteHeader />
      <main className="container">
        <AuctionView id={id} initial={await load(id)} />
      </main>
      <SiteFooter />
    </>
  );
}
