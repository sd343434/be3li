'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Be3liAppIcon } from '@be3li/ui/web';
import { LanguageToggle, LoginForm, useAuth, useI18n } from '@be3li/web-kit';

export default function AdminLoginPage() {
  const { status } = useAuth();
  const { t } = useI18n();
  const router = useRouter();

  useEffect(() => {
    if (status === 'signedIn') router.replace('/');
  }, [status, router]);

  return (
    <main className="auth-page">
      <div className="auth-top">
        <LanguageToggle />
      </div>
      <div className="auth-brand">
        <Be3liAppIcon variant="courier" size={72} />
        <strong>{t('brand.admin')}</strong>
      </div>
      <div className="auth-box">
        <LoginForm subtitle="auth.adminOnly" />
      </div>
    </main>
  );
}
