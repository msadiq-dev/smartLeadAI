'use client';

export default function GlobalErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="min-h-dvh bg-slate-50 font-sans text-base text-slate-900 antialiased">
        <main id="main-content" tabIndex={-1} className="flex min-h-dvh items-center justify-center px-4 py-10 sm:py-16">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-8">
            <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">
              Application error
            </p>
            <h1 className="mt-2 text-2xl font-semibold text-slate-900">
              SmartLead AI hit an unexpected problem
            </h1>
            <p className="mt-3 text-base text-slate-600 sm:text-sm">
              Your data is safe. Reload the page to continue working.
            </p>
            {error.digest && (
              <p className="mt-4 rounded-md bg-slate-100 px-3 py-2 font-mono text-xs text-slate-700 wrap-anywhere">
                Reference: {error.digest}
              </p>
            )}
            <div className="mt-6 flex justify-center gap-3">
              <button
                type="button"
                onClick={() => reset()}
                className="inline-flex min-h-11 items-center justify-center rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800"
              >
                Reload page
              </button>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
