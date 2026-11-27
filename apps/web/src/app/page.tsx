'use client';

import Link from 'next/link';
import { Be3liMark } from '@be3li/ui/web';
import { colors } from '@be3li/ui';
import { useAuth, useI18n } from '@be3li/web-kit';
import { SiteHeader } from './SiteHeader';

const icon = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;

export default function HomePage() {
  const { t } = useI18n();
  const { status } = useAuth();
  const start = status === 'signedIn' ? '/account' : '/login';

  return (
    <>
      <SiteHeader />
      <main>
        <section className="container hero">
          <div>
            <h1>
              {t('home.heroTitle1')}
              <span>{t('home.heroTitle2')}</span>
            </h1>
            <p>{t('home.heroBody')}</p>
            <Link className="btn btn-brand" href={start}>
              {t('nav.startSelling')}
            </Link>
          </div>
          <div className="hero-art" aria-hidden>
            <span className="badge">{t('home.badgeNew')} · {t('nav.reels')}</span>
            <Be3liMark size={220} color={colors.white} />
            <span className="badge badge-auction">{t('home.badgeAuction')}</span>
          </div>
        </section>

        <section className="container section">
          <h2>{t('home.waysTitle')}</h2>
          <div className="ways">
            <div className="card">
              <span className="way-icon" style={{ background: colors.brand }}>
                <svg {...icon} stroke={colors.ink}>
                  <rect x="4" y="5" width="16" height="14" rx="2" />
                  <path d="M4 16 L9 11 L13 15 L16 12 L20 16" />
                </svg>
              </span>
              <h3>{t('home.photoTitle')}</h3>
              <p className="muted">{t('home.photoBody')}</p>
            </div>
            <div className="card">
              <span className="way-icon" style={{ background: colors.ink }}>
                <svg {...icon} stroke={colors.white}>
                  <path d="M9 7 L17 12 L9 17 Z" />
                </svg>
              </span>
              <h3>{t('home.reelTitle')}</h3>
              <p className="muted">{t('home.reelBody')}</p>
            </div>
            <div className="card">
              <span className="way-icon" style={{ background: colors.auction }}>
                <svg {...icon} stroke={colors.white}>
                  <path d="M13 5 L19 11 M10 8 L16 14 M14.5 6.5 L8.5 12.5 M11.5 12.5 L4 20 M13 20 H20" />
                </svg>
              </span>
              <h3>{t('home.auctionTitle')}</h3>
              <p className="muted">{t('home.auctionBody')}</p>
            </div>
          </div>
        </section>

        <section className="container section duo">
          <div className="panel-ink">
            <h2>{t('home.deliveryTitle')}</h2>
            <p>{t('home.deliveryBody')}</p>
          </div>
          <div className="card">
            <h2>{t('home.trustTitle')}</h2>
            <p className="muted">{t('home.trustBody')}</p>
          </div>
        </section>
      </main>
      <footer className="site-footer">
        <div className="container">بيعلي — be3li</div>
      </footer>
    </>
  );
}
