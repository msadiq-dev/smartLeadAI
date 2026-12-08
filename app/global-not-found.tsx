import type { Metadata } from 'next';
import Link from 'next/link';
import { EnHtmlDocument } from '@/components/RootHtmlEn';
import { baseRootMetadata, baseRootViewport } from '@/lib/seo/root-metadata';

export const viewport = baseRootViewport;

export const metadata: Metadata = {
  ...baseRootMetadata,
  title: 'Page not found | SmartLead AI',
  robots: {
    index: false,
    follow: false,
  },
};

export default function GlobalNotFoundPage() {
  return (
    <EnHtmlDocument>
      <main className="flex min-h-screen flex-col items-center justify-center bg-[#FAF7F2] px-4 py-16 text-[#1C1C1A]">
        <div className="w-full max-w-lg rounded-xl border border-[#1C1C1A]/15 bg-white p-8 text-center">
          <p className="font-mono text-xs font-semibold tracking-widest text-[#5C6B4E] uppercase tabular-nums">
            404
          </p>
          <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#1C1C1A]">
            Page not found
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#4A4945]">
            The page you requested could not be found or is no longer available.
            Use one of the links below to continue.
          </p>

          <nav
            aria-label="Helpful navigation"
            className="mt-6 flex flex-wrap items-center justify-center gap-3"
          >
            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-[#C4552D] px-4 py-2 text-sm font-semibold text-[#FAF7F2] whitespace-nowrap transition-colors hover:bg-[#A64320] hover:text-white"
            >
              Home
            </Link>
            <Link
              href="/features"
              className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-[#1C1C1A]/25 bg-white px-4 py-2 text-sm font-medium text-[#1C1C1A] whitespace-nowrap transition-colors hover:bg-[#F4EFE6]"
            >
              Features
            </Link>
            <Link
              href="/pricing"
              className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-[#1C1C1A]/25 bg-white px-4 py-2 text-sm font-medium text-[#1C1C1A] whitespace-nowrap transition-colors hover:bg-[#F4EFE6]"
            >
              Pricing
            </Link>
            <Link
              href="/blog"
              className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-[#1C1C1A]/25 bg-white px-4 py-2 text-sm font-medium text-[#1C1C1A] whitespace-nowrap transition-colors hover:bg-[#F4EFE6]"
            >
              Blog
            </Link>
          </nav>
        </div>
      </main>
    </EnHtmlDocument>
  );
}
