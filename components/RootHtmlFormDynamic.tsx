import type { ReactNode } from 'react';
import {
  DM_Sans,
  JetBrains_Mono,
  Noto_Nastaliq_Urdu,
  Plus_Jakarta_Sans,
} from 'next/font/google';
import type { Locale } from '@/lib/i18n';
import '@/app/globals.css';

const dmSans = DM_Sans({
  subsets: ['latin'],
  variable: '--font-dm-sans',
  display: 'swap',
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-plus-jakarta',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

// preload: false ensures English requests on dynamic routes do not preload Urdu font files.
const notoNastaliqUrdu = Noto_Nastaliq_Urdu({
  subsets: ['arabic'],
  variable: '--font-urdu',
  display: 'swap',
  preload: false,
});

export function DynamicLocaleHtmlDocument({
  locale,
  children,
}: {
  locale: Locale;
  children: ReactNode;
}) {
  const isUrdu = locale === 'ur';

  return (
    <html
      lang={locale}
      dir={isUrdu ? 'rtl' : 'ltr'}
      className={
        isUrdu
          ? `${dmSans.variable} ${plusJakarta.variable} ${jetbrainsMono.variable} ${notoNastaliqUrdu.variable}`
          : `${dmSans.variable} ${plusJakarta.variable} ${jetbrainsMono.variable}`
      }
    >
      <body
        className={
          isUrdu
            ? 'bg-slate-50 font-urdu text-slate-900 antialiased'
            : 'bg-slate-50 font-sans text-slate-900 antialiased'
        }
      >
        {children}
      </body>
    </html>
  );
}
