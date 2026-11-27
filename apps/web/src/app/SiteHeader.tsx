'use client';

import Link from 'next/link';
import { Be3liLogo } from '@be3li/ui/web';
import { LanguageToggle, useAuth, useI18n } from '@be3li/web-kit';

export function SiteHeader() {
  const { t } = useI18n();
  const { status } = useAuth();
  return (
    <header className="container site-header">
      <Link href="/" aria-label={t('brand.name')} style={{ textDecoration: 'none' }}>
        <Be3liLogo size={30} />
      </Link>
      <nav aria-label={t('brand.name')}>
        <LanguageToggle />
        {status === 'signedIn' ? (
          <>
            <Link className="btn btn-small btn-outline" href="/notifications">
              {t('notif.title')}
            </Link>
            <Link className="btn btn-small btn-ink" href="/account">
              {t('nav.account')}
            </Link>
          </>
        ) : (
          <Link className="btn btn-small btn-outline" href="/login">
            {t('nav.login')}
          </Link>
        )}
      </nav>
    </header>
  );
}
