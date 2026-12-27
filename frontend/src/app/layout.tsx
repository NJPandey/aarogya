import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '@fontsource-variable/manrope';
import '@fontsource-variable/newsreader';
import '@fontsource-variable/newsreader/wght-italic.css';
import './globals.css';
import { Providers } from '@/components/providers';

export const metadata: Metadata = {
  title: {
    default: 'AarogyaOS · OPD workspace',
    template: '%s · AarogyaOS',
  },
  description:
    'AarogyaOS is the calm, connected OPD workspace — patient history, consultations, diagnostics, pharmacy and day care in one place.',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: '/favicon.svg',
    apple: '/apple-touch-icon.png',
  },
  appleWebApp: {
    capable: true,
    title: 'AarogyaOS',
    statusBarStyle: 'default',
  },
};

export const viewport: Viewport = {
  themeColor: '#123B34',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

const themeScript = [
  '(function(){try{var t=localStorage.getItem("aarogya-theme");',
  'if(t==="light"||t==="dark")document.documentElement.dataset.theme=t;}catch(e){}})();',
].join('');

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
