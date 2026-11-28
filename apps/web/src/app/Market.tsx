'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { conditionKey, ITEM_CONDITIONS, type CategoryNode, type ItemCondition, type ListingCard, type ListingPage, type ListingSort, type MessageKey } from '@be3li/shared';
import { useAuth, useI18n } from '@be3li/web-kit';
import { BannerStrip, ListingTile } from './shop';

type Tab = 'new' | 'used' | 'auction';
const TABS: { id: Tab; label: MessageKey }[] = [
  { id: 'new', label: 'market.new' },
  { id: 'used', label: 'market.used' },
  { id: 'auction', label: 'market.auction' },
];
const NO_FILTERS = { priceMin: '', priceMax: '', city: '', condition: '' as ItemCondition | '', sort: 'newest' as ListingSort };

/** السوق: جديد · مستعمل · مزاد، بحث، تصنيفات، فلترة، وشبكة الإعلانات. */
export function Market({ categories, initial }: { categories: CategoryNode[]; initial: ListingPage | null }) {
  const { t, locale } = useI18n();
  const { api } = useAuth();
  const [tab, setTab] = useState<Tab>('new');
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [filters, setFilters] = useState(NO_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const [items, setItems] = useState<ListingCard[]>(initial?.items ?? []);
  const [total, setTotal] = useState(initial?.total ?? 0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(initial === null);
  const [approximate, setApproximate] = useState(false);
  const request = useRef(0);
  // The server already rendered the first page of the new market.
  const skipFirst = useRef(initial !== null);

  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get('tab');
    if (wanted === 'used' || wanted === 'auction') setTab(wanted);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), 350);
    return () => clearTimeout(timer);
  }, [text]);

  const load = useCallback(
    async (nextPage: number) => {
      const id = ++request.current;
      setLoading(true);
      try {
        if (tab === 'auction') {
          const auctions = await api.auctions.list(q || undefined);
          if (id !== request.current) return;
          setItems(auctions);
          setTotal(auctions.length);
          setPage(1);
          return;
        }
        const result = await api.listings.search({
          // A search looks in every section at once.
          market: q ? undefined : tab,
          categoryId: category ?? undefined,
          q: q || undefined,
          priceMin: filters.priceMin ? Number(filters.priceMin) : undefined,
          priceMax: filters.priceMax ? Number(filters.priceMax) : undefined,
          city: filters.city || undefined,
          condition: tab === 'used' && filters.condition ? filters.condition : undefined,
          sort: filters.sort,
          page: nextPage,
        });
        if (id !== request.current) return;
        setApproximate(!!result.approximate);
        setItems((current) => (nextPage === 1 ? result.items : [...current, ...result.items]));
        setTotal(result.total);
        setPage(nextPage);
      } catch {
        if (id === request.current && nextPage === 1) setItems([]);
      } finally {
        if (id === request.current) setLoading(false);
      }
    },
    [api, tab, category, q, filters],
  );

  useEffect(() => {
    if (skipFirst.current) {
      skipFirst.current = false;
      return;
    }
    void load(1);
  }, [load]);

  const name = (c: { nameAr: string; nameEn: string }) => (locale === 'ar' ? c.nameAr : c.nameEn);
  const filtered = filters.priceMin || filters.priceMax || filters.city || filters.condition || filters.sort !== 'newest';

  return (
    <div className="stack market">
      <h1 className="sr-only">{t('brand.name')} — {t('brand.tagline')}</h1>
      <div className="market-top">
        <div className="tabs" role="tablist">
          {TABS.map((item) => (
            <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} data-testid={`tab-${item.id}`} className={`tab tab-${item.id}${tab === item.id ? ' is-on' : ''}`} onClick={() => setTab(item.id)}>
              {t(item.label)}
            </button>
          ))}
        </div>
        <div className="search">
            <input className="input" type="search" data-testid="search" aria-label={t('common.search')} placeholder={t('home.searchPlaceholder')} value={text} onChange={(e) => setText(e.target.value)} />
            {tab === 'auction' ? null : <button type="button" className={`btn btn-small ${filtered ? 'btn-ink' : 'btn-outline'}`} data-testid="filters-toggle" aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}>
              {t('filter.title')}
            </button>}
        </div>
      </div>

      {tab !== 'auction' && showFilters ? (
        <div className="card filters">
          <div className="field"><label htmlFor="f-min">{t('filter.priceMin')}</label><input id="f-min" className="input ltr" inputMode="decimal" value={filters.priceMin} onChange={(e) => setFilters({ ...filters, priceMin: e.target.value.replace(/[^0-9.]/g, '') })} /></div>
          <div className="field"><label htmlFor="f-max">{t('filter.priceMax')}</label><input id="f-max" className="input ltr" inputMode="decimal" value={filters.priceMax} onChange={(e) => setFilters({ ...filters, priceMax: e.target.value.replace(/[^0-9.]/g, '') })} /></div>
          <div className="field"><label htmlFor="f-city">{t('filter.city')}</label><input id="f-city" className="input" value={filters.city} onChange={(e) => setFilters({ ...filters, city: e.target.value })} /></div>
          {tab === 'used' ? (
            <div className="field">
              <label htmlFor="f-cond">{t('filter.condition')}</label>
              <select id="f-cond" className="input" value={filters.condition} onChange={(e) => setFilters({ ...filters, condition: e.target.value as ItemCondition | '' })}>
                <option value="">{t('filter.any')}</option>
                {ITEM_CONDITIONS.map((c) => <option key={c} value={c}>{t(conditionKey(c))}</option>)}
              </select>
            </div>
          ) : null}
          <div className="field">
            <label htmlFor="f-sort">{t('filter.sort')}</label>
            <select id="f-sort" className="input" value={filters.sort} onChange={(e) => setFilters({ ...filters, sort: e.target.value as ListingSort })}>
              <option value="newest">{t('filter.newest')}</option>
              <option value="cheapest">{t('filter.cheapest')}</option>
            </select>
          </div>
          {filtered ? <button type="button" className="btn btn-link" onClick={() => setFilters(NO_FILTERS)}>{t('filter.clear')}</button> : null}
        </div>
      ) : null}

      {tab !== 'auction' ? (
        <div className="chips" role="group" aria-label={t('listing.category')}>
          <button type="button" className={`chip${category === null ? ' is-on' : ''}`} onClick={() => setCategory(null)}>{t('common.all')}</button>
          {categories.map((c) => (
            <button key={c.id} type="button" data-testid="category-chip" className={`chip${category === c.id ? ' is-on' : ''}`} onClick={() => setCategory(c.id)}>{name(c)}</button>
          ))}
        </div>
      ) : (
        <p className="muted">{t('auction.depositNote')}</p>
      )}

      <BannerStrip placement={tab === 'auction' ? 'auctions' : 'home'} categoryId={tab === 'auction' ? null : category} />

      {!loading || items.length > 0 ? <p className="hint" data-testid="result-count">{t('home.results', { count: total })}{q && tab !== 'auction' ? ` · ${t('search.allSections')}` : ''}</p> : null}
      {approximate ? <p className="hint" data-testid="search-approximate" style={{ color: 'var(--color-brand-text)' }}>{t('search.approximate', { q })}</p> : null}

      {items.length > 0 ? (
        <div className="grid">{items.map((item) => <ListingTile key={item.id} listing={item} />)}</div>
      ) : loading ? (
        <p className="muted center">{t('common.loading')}</p>
      ) : (
        <div className="empty" data-testid="empty">
          <strong>{t(tab === 'auction' ? 'auction.empty' : 'home.empty')}</strong>
          {tab === 'auction' ? null : <span className="muted">{t('home.emptyHint')}</span>}
        </div>
      )}

      {tab !== 'auction' && items.length < total ? (
        <button type="button" className="btn btn-outline center-btn" data-testid="load-more" disabled={loading} onClick={() => load(page + 1)}>
          {loading ? t('common.loading') : t('home.loadMore')}
        </button>
      ) : null}
    </div>
  );
}
