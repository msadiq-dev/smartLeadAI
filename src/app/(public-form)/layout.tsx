import type { Metadata } from 'next';
import Link from 'next/link';
import { enCopy } from '@/lib/i18n/en';

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

export default function PublicFormLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="min-h-dvh flex flex-col bg-slate-50 text-slate-900 safe-top-bar safe-bottom-pad">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <main id="main-content" tabIndex={-1} className="flex flex-1 items-center justify-center px-3 py-6 sm:px-6 sm:py-10 focus:outline-none">
        <div className="w-full min-w-0 max-w-lg rounded-xl border border-slate-200 bg-white p-4 sm:p-8">
          {children}
        </div>
      </main>
      <footer className="py-4 px-4 text-center text-xs text-slate-500 flex flex-wrap items-center justify-center gap-1">
        <span>Powered by {enCopy.brandName}</span>
        <span className="mx-1" aria-hidden="true">·</span>
        <Link href="/privacy" className="inline-flex min-h-11 items-center px-2 hover:text-slate-800 underline underline-offset-2">
          Privacy Policy
        </Link>
        <span aria-hidden="true">·</span>
        <Link href="/terms" className="inline-flex min-h-11 items-center px-2 hover:text-slate-800 underline underline-offset-2">
          Terms
        </Link>
      </footer>
    </div>
  );
}
