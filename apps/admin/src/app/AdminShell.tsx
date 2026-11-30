'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import type { MessageKey } from '@be3li/shared';
import { Be3liMark } from '@be3li/ui/web';
import { useAuth, useI18n } from '@be3li/web-kit';
import { Icon, type IconName } from './icons';
import { LicenseGate, useLicense } from './LicenseGate';

const NAV: { href: string; label: MessageKey; icon: IconName }[] = [
  { href: '/', label: 'dash.title', icon: 'grid' },
  { href: '/applications', label: 'admin.applications', icon: 'file' },
  { href: '/orders', label: 'admin.orders', icon: 'bag' },
  { href: '/deliveries', label: 'admin.deliveries', icon: 'truck' },
  { href: '/couriers', label: 'admin.couriers', icon: 'helmet' },
  { href: '/companies', label: 'admin.companies', icon: 'users' },
  { href: '/listings', label: 'admin.listings', icon: 'tag' },
  { href: '/topups', label: 'admin.topups', icon: 'plus' },
  { href: '/banners', label: 'admin.banners', icon: 'globe' },
  { href: '/reports', label: 'admin.reports', icon: 'bell' },
  { href: '/subscriptions', label: 'admin.subscriptions', icon: 'calendar' },
  { href: '/users', label: 'admin.users', icon: 'users' },
  { href: '/categories', label: 'admin.categories', icon: 'folder' },
  { href: '/integrations', label: 'admin.integrations', icon: 'globe' },
  { href: '/settings', label: 'admin.settings', icon: 'gear' },
];
const COMPANY_NAV: typeof NAV = [{ href: '/company', label: 'company.title', icon: 'truck' }];
/** Only in a sold or rented copy: its owner asks the seller for an addition. */
const CUSTOMIZE: (typeof NAV)[number] = { href: '/customize', label: 'custom.title', icon: 'plus' };

/**
 * Frame for every admin page: icon rail, top bar, and the page itself.
 * `aside` is the tall panel beside the top bar (the dashboard's tracker).
 * Signed-out visitors are sent to the login page.
 */
type ShellProps = { children: ReactNode; aside?: ReactNode; bare?: boolean };

export function AdminShell(props: ShellProps) {
  const { status } = useAuth();
  const { t } = useI18n();
  const router = useRouter();
  useEffect(() => {
    if (status === 'signedOut') router.replace('/login');
  }, [status, router]);
  if (status !== 'signedIn') return <p className="adm-loading muted">{t('common.loading')}</p>;
  return (
    <LicenseGate>
      <Frame {...props} />
    </LicenseGate>
  );
}

function Frame({ children, aside, bare = false }: ShellProps) {
  const { status, signOut, user } = useAuth();
  const license = useLicense();
  const { t, locale, setLocale } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const [query, setQuery] = useState('');

  // A delivery company's dispatcher sees the company pages and nothing else.
  const dispatcher = user?.role === 'dispatcher';
  useEffect(() => {
    if (status === 'signedOut') router.replace('/login');
    else if (status === 'signedIn' && dispatcher && !pathname.startsWith('/company')) router.replace('/company');
  }, [status, router, dispatcher, pathname]);

  if (status !== 'signedIn') {
    return <p className="adm-loading muted">{t('common.loading')}</p>;
  }

  const isActive = (href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href));

  function search(event: FormEvent) {
    event.preventDefault();
    router.push(`/users${query.trim() ? `?q=${encodeURIComponent(query.trim())}` : ''}`);
  }

  return (
    <div className="adm">
      <aside className="adm-rail">
        <Link href="/" className="adm-round adm-logo" aria-label={t('brand.admin')}>
          <Be3liMark size={24} />
        </Link>
        <nav className="adm-rail-nav" aria-label={t('brand.admin')}>
          {(dispatcher ? COMPANY_NAV : license.required ? [...NAV, CUSTOMIZE] : NAV).map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="adm-round"
              aria-label={t(item.label)}
              title={t(item.label)}
              aria-current={isActive(item.href) ? 'page' : undefined}
            >
              <Icon name={item.icon} />
            </Link>
          ))}
        </nav>
        <div className="adm-rail-end">
          <button
            type="button"
            className="adm-round"
            aria-label={t('dash.language')}
            title={locale === 'ar' ? 'English' : 'العربية'}
            onClick={() => setLocale(locale === 'ar' ? 'en' : 'ar')}
          >
            <Icon name="globe" />
          </button>
          <button type="button" className="adm-round" aria-label={t('auth.logout')} title={t('auth.logout')} onClick={signOut}>
            <Icon name="logout" />
          </button>
        </div>
      </aside>

      <div className={`adm-body${aside ? ' has-aside' : ''}`}>
        <header className="adm-top" style={dispatcher ? { display: 'none' } : undefined}>
          <Link href="/categories" className="adm-pill-dark">
            <Icon name="plus" size={18} />
            {t('dash.addCategory')}
          </Link>
          <form className="adm-search" role="search" onSubmit={search}>
            <Icon name="search" size={18} />
            <input
              type="search"
              aria-label={t('dash.search')}
              placeholder={t('dash.search')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </form>
          <Link href="/applications" className="adm-round" aria-label={t('admin.applications')} title={t('admin.applications')}>
            <Icon name="bell" />
          </Link>
        </header>
        {aside ? <div className="adm-aside">{aside}</div> : null}
        {bare ? children : <main className="adm-page stack">{children}</main>}
      </div>
    </div>
  );
}
