import type { Metadata } from 'next';
import Link from 'next/link';
import { enCopy } from '@/lib/i18n/en';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

export default function AuthLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="min-h-dvh flex flex-col bg-slate-50 safe-bottom-pad">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <header className="border-b border-slate-200 bg-white safe-top-bar pb-2 sm:pb-3">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 sm:px-6">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap"
          >
            {enCopy.brandName}
          </Link>
          <Link
            href="/"
            className="inline-flex min-h-11 items-center px-2 text-sm font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
          >
            Back to home
          </Link>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="flex flex-1 items-center justify-center px-3 py-6 sm:px-6 sm:py-12 focus:outline-none">
        <div className="w-full max-w-md space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-8">
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}
