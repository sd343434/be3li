import type { Metadata, Viewport } from 'next';
import { Readex_Pro } from 'next/font/google';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { isRtl } from '@be3li/shared';
import { AuthProvider, I18nProvider } from '@be3li/web-kit';
import { LOCALE_COOKIE, localeFromCookie } from '@be3li/web-kit/server';
import '@be3li/ui/tokens.css';
import '@be3li/web-kit/kit.css';
import './app.css';

const readex = Readex_Pro({ subsets: ['arabic', 'latin'], weight: ['400', '600', '700'], display: 'swap' });

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export const metadata: Metadata = {
  title: 'بيعلي — be3li',
  description: 'اعرض، بيع، وإحنا منوصّل.',
};

export const viewport: Viewport = { themeColor: '#FFFFFF' };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = localeFromCookie((await cookies()).get(LOCALE_COOKIE)?.value);
  return (
    <html lang={locale} dir={isRtl(locale) ? 'rtl' : 'ltr'} className={readex.className}>
      <body>
        <I18nProvider initialLocale={locale}>
          <AuthProvider app="web" baseUrl={API_URL}>
            {children}
          </AuthProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
