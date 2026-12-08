import type { ReactNode } from 'react';
import Link from 'next/link';
import { EnHtmlDocument } from '@/components/RootHtmlEn';
import { baseRootMetadata, baseRootViewport } from '@/lib/seo/root-metadata';

export const metadata = baseRootMetadata;
export const viewport = baseRootViewport;

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <EnHtmlDocument>
      <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col justify-center px-4 py-12">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-8 text-center">
            <Link
              href="/"
              className="inline-block text-xl font-semibold tracking-tight text-slate-900"
            >
              SmartLead AI
            </Link>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
            {children}
          </div>
        </div>
      </div>
    </EnHtmlDocument>
  );
}
