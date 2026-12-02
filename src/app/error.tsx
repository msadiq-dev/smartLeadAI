'use client';

import Link from 'next/link';
import { useEffect } from 'react';

export default function AppErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Log only the opaque Next.js digest (never stack trace or request content)
    if (error.digest) {
      console.error('SmartLead UI error digest:', error.digest);
    }
  }, [error.digest]);

  return (
    <main id="main-content" tabIndex={-1} className="flex min-h-[70dvh] items-center justify-center px-4 py-10 sm:py-16">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">
          Something went wrong
        </p>
        <h1 className="mt-2 text-2xl font-semibold text-slate-900">
          We couldn&apos;t load this view
        </h1>
        <p className="mt-3 text-base text-slate-600 sm:text-sm">
          Please try again. If the issue persists, share the reference code below with your workspace administrator.
        </p>
        {error.digest && (
          <p className="mt-4 rounded-md bg-slate-100 px-3 py-2 font-mono text-xs text-slate-700 wrap-anywhere">
            Reference: {error.digest}
          </p>
        )}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex min-h-11 items-center justify-center rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800"
          >
            Try again
          </button>
          <Link
            href="/dashboard"
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Go to dashboard
          </Link>
        </div>
      </div>
    </main>
  );
}
