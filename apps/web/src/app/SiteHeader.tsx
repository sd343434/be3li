'use client';

import Link from 'next/link';
import { Be3liLogo } from '@be3li/ui/web';
import { LanguageToggle, useAuth, useI18n } from '@be3li/web-kit';
import { useShop } from './shop';

export function SiteHeader() {
  const { t } = useI18n();
  const { status } = useAuth();
  const { cartCount } = useShop();
  return (
    <header className="container site-header">
      <Link href="/" aria-label={t('brand.name')} style={{ textDecoration: 'none' }}>
        <Be3liLogo size={30} />
      </Link>
      <nav aria-label={t('brand.name')}>
        <LanguageToggle />
        {status === 'signedIn' ? (
          <>
            <Link className="btn btn-small btn-outline" href="/cart" data-testid="nav-cart">
              {t('cart.title')}
              {cartCount > 0 ? <span className="count">{cartCount}</span> : null}
            </Link>
            <Link className="btn btn-small btn-outline hide-narrow" href="/orders">{t('orders.title')}</Link>
            <Link className="btn btn-small btn-outline hide-narrow" href="/notifications">{t('notif.title')}</Link>
            <Link className="btn btn-small btn-ink" href="/account">{t('nav.account')}</Link>
          </>
        ) : (
          <Link className="btn btn-small btn-ink" href="/login">{t('nav.login')}</Link>
        )}
      </nav>
    </header>
  );
}

/** The apps are not in the stores yet: the buttons say so instead of leading nowhere. */
export function SiteFooter() {
  const { t } = useI18n();
  return (
    <footer className="site-footer">
      <div className="container footer-grid">
        <div>
          <Be3liLogo size={26} />
          <p className="muted">{t('brand.tagline')}</p>
        </div>
        <div className="stack" style={{ gap: 'var(--space-sm)' }}>
          <strong>{t('web.getApp')}</strong>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <span className="store" aria-disabled>App Store · {t('common.soon')}</span>
            <span className="store" aria-disabled>Google Play · {t('common.soon')}</span>
          </div>
          <span className="hint">{t('web.sellInApp')}</span>
        </div>
        <div className="stack" style={{ gap: 'var(--space-xs)' }}>
          <Link href="/">{t('nav.home')}</Link>
          <Link href="/?tab=auction">{t('auction.title')}</Link>
          <Link href="/sell">{t('nav.startSelling')}</Link>
        </div>
      </div>
    </footer>
  );
}
