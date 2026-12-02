import type { Metadata, Viewport } from 'next';
import {
  Plus_Jakarta_Sans,
  DM_Sans,
  JetBrains_Mono,
  Noto_Nastaliq_Urdu,
} from 'next/font/google';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-plus-jakarta',
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-dm-sans',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-jetbrains-mono',
});

const notoNastaliqUrdu = Noto_Nastaliq_Urdu({
  subsets: ['arabic', 'latin'],
  weight: ['400', '600'],
  variable: '--font-urdu',
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  title: 'SmartLead AI — Local-Language Lead Response for Real Estate Teams',
  description:
    'Multi-tenant SaaS for lead capture, AI qualification, and English, Urdu, and Roman Urdu reply drafting for real estate agencies and small service teams.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${dmSans.variable} ${jetbrainsMono.variable} ${notoNastaliqUrdu.variable}`}
    >
      <body className="min-h-dvh bg-slate-50 text-base text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );
}
