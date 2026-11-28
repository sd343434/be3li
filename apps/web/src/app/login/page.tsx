'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Be3liLogo } from '@be3li/ui/web';
import { LanguageToggle, LoginForm, useAuth, useI18n } from '@be3li/web-kit';

export default function LoginPage() {
  const { status } = useAuth();
  const { t } = useI18n();
  const router = useRouter();

  useEffect(() => {
    if (status !== 'signedIn') return;
    // Back to where the visitor was going — only ever a path on this site.
    const next = new URLSearchParams(window.location.search).get('next');
    router.replace(next && next.startsWith('/') && !next.startsWith('//') ? next : '/');
  }, [status, router]);

  return (
    <main className="auth-page">
      <div className="auth-top">
        <LanguageToggle />
      </div>
      <div className="auth-brand">
        <Link href="/" aria-label={t('brand.name')} style={{ textDecoration: 'none' }}>
          <Be3liLogo size={52} />
        </Link>
        <p className="muted">{t('brand.tagline')}</p>
      </div>
      <div className="auth-box">
        <LoginForm />
      </div>
    </main>
  );
}
