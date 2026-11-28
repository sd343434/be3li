/** Server-side reads of the public API, for pages that are rendered for search engines. */
export const API_URL = process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
/** The public address of the site, for canonical links and sharing. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? 'https://be3li.net').replace(/\/$/, '');

/** Returns null on any failure: a page then renders its empty or not-found state. */
export async function apiGet<T>(path: string, revalidate = 30): Promise<T | null> {
  try {
    const res = await fetch(`${API_URL}${path}`, { next: { revalidate } });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

export const mediaUrl = (uploadId: string) => `${process.env.NEXT_PUBLIC_API_URL ?? API_URL}/media/${uploadId}`;
