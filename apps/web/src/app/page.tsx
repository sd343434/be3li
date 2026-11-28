import type { CategoryNode, ListingPage } from '@be3li/shared';
import { apiGet } from '../lib/server-api';
import { Market } from './Market';
import { SiteFooter, SiteHeader } from './SiteHeader';

/** The home page is the market itself; its first page of listings is rendered on the server. */
export default async function HomePage() {
  const [categories, first] = await Promise.all([apiGet<CategoryNode[]>('/categories', 300), apiGet<ListingPage>('/listings?market=new')]);
  return (
    <>
      <SiteHeader />
      <main className="container">
        <Market categories={categories ?? []} initial={first} />
      </main>
      <SiteFooter />
    </>
  );
}
