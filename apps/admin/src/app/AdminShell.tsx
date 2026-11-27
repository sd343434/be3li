'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import type { MessageKey } from '@be3li/shared';
import { Be3liLogo } from '@be3li/ui/web';
import { colors } from '@be3li/ui';
import { LanguageToggle, useAuth, useI18n } from '@be3li/web-kit';

const NAV: { href: string; label: MessageKey }[] = [
  { href: '/', label: 'admin.applications' },
  { href: '/users', label: 'admin.users' },
  { href: '/categories', label: 'admin.categories' },
];

/** Frame for every admin page: sends signed-out visitors to the login page. */
export function AdminShell({ children }: { children: ReactNode }) {
  const { status, signOut } = useAuth();
  const { t } = useI18n();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (status === 'signedOut') router.replace('/login');
  }, [status, router]);

  if (status !== 'signedIn') {
    return <p className="container muted admin-main">{t('common.loading')}</p>;
  }

  const isActive = (href: string) => (href === '/' ? pathname === '/' || pathname.startsWith('/applications') : pathname.startsWith(href));

  return (
    <>
      <header className="admin-bar">
        <div className="container">
          <div className="row">
            <Be3liLogo size={24} color={colors.white} />
            <span className="title">{t('brand.admin')}</span>
          </div>
          <div className="row">
            <LanguageToggle />
            <button type="button" className="btn btn-small btn-brand" onClick={signOut}>
              {t('auth.logout')}
            </button>
          </div>
        </div>
        <nav className="container admin-nav" aria-label={t('brand.admin')}>
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} aria-current={isActive(item.href) ? 'page' : undefined}>
              {t(item.label)}
            </Link>
          ))}
        </nav>
      </header>
      <main className="container admin-main stack">{children}</main>
    </>
  );
}
